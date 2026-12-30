import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { Types } from "mongoose";
import { app } from "../app.js";
import { env } from "../config/env.js";
import { User, RefreshSession } from "../models/auth.js";
import {
  Repository,
  Analysis,
  File,
  Issue,
  ArchiveFile,
} from "../models/index.js";
import { connectTestDatabase, closeTestDatabase } from "./test-database.js";
import {
  account,
  agent,
  authenticated,
  headers,
  password,
} from "./session-fixture.js";
import { storedZip } from "./zip-fixture.js";
import { assignLegacy } from "../migrate-ownership.js";

// Password screening is covered separately with the real service and mocked HTTP responses.
vi.mock("../services/password-check.js", () => ({ checkPassword: vi.fn() }));

const prefix =
  env.NODE_ENV === "production" || env.CLIENT_ORIGIN.startsWith("https:")
    ? "__Host-"
    : "";
const access = prefix + "tracelyt_access";
const refresh = prefix + "tracelyt_refresh";
const signup = {
  name: "  Test User ",
  email: "  First@Example.test ",
  password,
  confirmPassword: password,
};
const sessionCookies = (response: { headers: Record<string, unknown> }) =>
  (response.headers["set-cookie"] as string[]).map(
    (value) => value.split(";")[0],
  );
const withCookie = (cookie: string) => agent().set("Cookie", cookie);

test("public health and protected routes reject missing, malformed, expired and wrong-purpose credentials", async () => {
  expect((await request(app).get("/api/health")).status).toBe(503);
  for (const path of [
    "/api/auth/me",
    "/api/dashboard",
    "/api/repositories",
    "/api/issues",
    "/api/analyses/" + new Types.ObjectId(),
  ])
    expect(
      (
        await request(app)
          .get(path)
          .set("X-User-Id", String(new Types.ObjectId()))
      ).status,
    ).toBe(401);
  const sign = (audience: string, exp: number) =>
    jwt.sign({ sid: String(new Types.ObjectId()), exp }, env.JWT_SECRET, {
      subject: String(new Types.ObjectId()),
      issuer: "tracelyt",
      audience,
    });
  for (const value of [
    "malformed",
    sign("access", 1),
    sign("refresh", Math.floor(Date.now() / 1000) + 60),
  ])
    expect(
      (await withCookie(access + "=" + value).get("/api/dashboard")).status,
    ).toBe(401);
  expect(
    (await withCookie(refresh + "=bad").post("/api/auth/refresh")).status,
  ).toBe(401);
  expect((await agent().post("/api/repositories/demo")).status).toBe(401);
});

test("state changes require the exact origin and custom header, including authentication and ZIP upload", async () => {
  for (const path of [
    "/api/auth/signup",
    "/api/auth/login",
    "/api/auth/refresh",
    "/api/auth/logout",
    "/api/repositories/archive",
    "/api/issues",
  ]) {
    expect(
      (await request(app).post(path).set("Origin", env.CLIENT_ORIGIN)).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(path)
          .set({ ...headers, Origin: "https://other.example" })
      ).status,
    ).toBe(403);
  }
  const response = await request(app)
    .options("/api/auth/login")
    .set("Origin", env.CLIENT_ORIGIN)
    .set("Access-Control-Request-Method", "POST");
  expect(response.headers["access-control-allow-origin"]).toBe(
    env.CLIENT_ORIGIN,
  );
  expect(response.headers["access-control-allow-credentials"]).toBe("true");
});

test("invalid signup fields fail before persistence", async () => {
  for (const input of [
    { confirmPassword: "wrong" },
    { password: "seven!!", confirmPassword: "seven!!" },
    { email: "bad" },
    { name: " " },
    { password: "é".repeat(1025), confirmPassword: "é".repeat(1025) },
  ])
    expect(
      (
        await agent()
          .post("/api/auth/signup")
          .send({ ...signup, ...input })
      ).status,
    ).toBe(400);
});

const uri = process.env.TEST_MONGODB_URI;
describe.skipIf(!uri)("isolated accounts and session lifecycle", () => {
  let database: string;
  beforeAll(async () => {
    database = await connectTestDatabase(uri!);
    await Promise.all([
      User.init(),
      RefreshSession.init(),
      Repository.init(),
      Analysis.init(),
      File.init(),
      ArchiveFile.init(),
      Issue.init(),
    ]);
  }, 20000);
  afterAll(async () => {
    if (database) await closeTestDatabase(database);
  });

  test("normalized signup, bcrypt, duplicate rejection, generic login errors and profile", async () => {
    const api = agent();
    const created = await api.post("/api/auth/signup").send(signup);
    expect(created.status).toBe(201);
    expect(created.body.data).toEqual({
      _id: expect.any(String),
      name: "Test User",
      email: "first@example.test",
    });
    expect(created.headers["cache-control"]).toContain("no-store");
    for (const value of created.headers["set-cookie"] as unknown as string[]) {
      expect(value).toContain("HttpOnly");
      expect(value).toContain("SameSite=Strict");
      if (prefix) expect(value).toContain("Secure");
    }
    const user = await User.findOne({ email: "first@example.test" }).select(
      "+passwordHash",
    );
    expect(user?.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(user?.toJSON()).not.toHaveProperty("passwordHash");
    expect(
      (await authenticated(created).get("/api/auth/me")).body.data,
    ).toEqual(created.body.data);
    expect(
      (
        await agent()
          .post("/api/auth/signup")
          .send({ ...signup, email: "first@example.test" })
      ).status,
    ).toBe(409);
    const wrong = await agent()
      .post("/api/auth/login")
      .send({ email: signup.email, password: "incorrect" });
    const unknown = await agent()
      .post("/api/auth/login")
      .send({ email: "unknown@example.test", password: "incorrect" });
    expect(wrong.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    const login = await authenticated(created)
      .post("/api/auth/login")
      .send({ email: signup.email, password });
    expect(login.status).toBe(200);
    expect(login.body.data).toEqual(created.body.data);
    expect(
      (await withCookie(sessionCookies(created)[0]).get("/api/auth/me")).status,
    ).toBe(401);
    const original = sessionCookies(login);
    const rotated = await withCookie(original[1]).post("/api/auth/refresh");
    expect(rotated.status).toBe(200);
    expect(rotated.body.data).toEqual({ refreshed: true });
    const current = sessionCookies(rotated);
    expect(current[1]).not.toEqual(original[1]);
    expect(
      (await withCookie(original[1]).post("/api/auth/refresh")).status,
    ).toBe(401);
    expect((await withCookie(current[0]).get("/api/auth/me")).status).toBe(401);
    expect(
      (await withCookie(current[1]).post("/api/auth/refresh")).status,
    ).toBe(401);
  }, 20000);

  test("logout invalidates copied access and refresh credentials immediately", async () => {
    const response = await agent()
      .post("/api/auth/login")
      .send({ email: signup.email, password });
    const [a, r] = sessionCookies(response);
    const loggedOut = await withCookie(r).post("/api/auth/logout");
    expect(loggedOut.status).toBe(200);
    expect((await withCookie(a).get("/api/dashboard")).status).toBe(401);
    expect((await withCookie(r).post("/api/auth/refresh")).status).toBe(401);
  }, 10000);

  test("same GitHub URL, ZIP and demo stay private, including every graph and mutation endpoint", async () => {
    const alice = await account();
    const bob = await account();
    const a = alice.api,
      b = bob.api;
    const url = "https://github.com/acme/shared";
    const mock = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            name: "shared",
            owner: { login: "acme" },
            default_branch: "main",
            private: false,
          }),
        ),
    );
    try {
      const first = await a
        .post("/api/repositories")
        .send({ url, userId: bob.userId });
      const second = await b.post("/api/repositories").send({ url });
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(first.body.data.userId).toBe(alice.userId);
      expect(first.body.data._id).not.toBe(second.body.data._id);
      expect(
        (await a.post("/api/repositories").send({ url })).body.data._id,
      ).toBe(first.body.data._id);
    } finally {
      mock.mockRestore();
    }
    const zip = storedZip({ "a.py": "import b", "b.py": "import a" });
    const upload = (api: typeof a) =>
      api
        .post("/api/repositories/archive?name=shared.zip")
        .set("Content-Type", "application/zip")
        .send(zip);
    const repo = (await upload(a)).body.data._id;
    expect((await upload(b)).body.data._id).not.toBe(repo);
    const demo = (await a.post("/api/repositories/demo")).body.data._id;
    expect((await b.post("/api/repositories/demo")).body.data._id).not.toBe(
      demo,
    );
    const analysis = (await a.post("/api/repositories/" + repo + "/analyze"))
      .body.data;
    expect(analysis).toMatchObject({
      status: "complete",
      edgeCount: 2,
      cycleCount: 1,
    });
    const issue = (
      await a
        .post("/api/issues")
        .send({ repositoryId: repo, title: "Private", userId: bob.userId })
    ).body.data;
    expect(issue.userId).toBe(alice.userId);
    const base = "/api/analyses/" + analysis._id;
    for (const path of [
      "",
      "/status",
      "/files",
      "/file?path=a.py",
      "/dependencies",
      "/cycles",
      "/impact?path=a.py",
    ])
      expect(
        (await b.get(base + path).set("X-User-Id", alice.userId)).status,
      ).toBe(404);
    const repositoryPath = "/api/repositories/" + repo;
    for (const path of [
      repositoryPath,
      repositoryPath + "/analyses",
      "/api/issues/" + issue._id,
      "/api/issues?repositoryId=" + repo,
    ])
      expect((await b.get(path)).status).toBe(404);
    for (const path of ["/analyze", "/analyses/start"])
      expect((await b.post(repositoryPath + path)).status).toBe(404);
    expect((await b.delete(repositoryPath)).status).toBe(404);
    expect(
      (await b.post("/api/issues").send({ repositoryId: repo, title: "try" }))
        .status,
    ).toBe(404);
    expect(
      (await b.patch("/api/issues/" + issue._id).send({ status: "Resolved" }))
        .status,
    ).toBe(404);
    expect((await b.delete("/api/issues/" + issue._id)).status).toBe(404);
    expect(
      (await b.get("/api/issues?userId=" + alice.userId)).body.data,
    ).toEqual([]);
    const dashboard = (await b.get("/api/dashboard")).body.data;
    expect(dashboard).toMatchObject({
      repositories: 3,
      openIssues: 0,
      files: 7,
      dependencies: 5,
      cycles: 1,
    });
    expect(dashboard.recent).toHaveLength(1);
    expect(dashboard.recent[0].userId).toBe(bob.userId);
    expect((await a.get("/api/dashboard")).body.data.openIssues).toBe(1);
    expect((await a.get(repositoryPath + "/analyses")).body.data).toHaveLength(
      1,
    );
    expect((await a.get(base + "/file?path=a.py")).body.data.content).toBe(
      "import b",
    );
    expect((await a.get("/api/issues/" + issue._id)).body.data.status).toBe(
      "Open",
    );
  }, 30000);

  test("unowned legacy records stay quarantined, including same-URL imports and dry-run migration", async () => {
    const { api, userId } = await account();
    const repo = new Types.ObjectId(),
      analysis = new Types.ObjectId();
    await Repository.collection.insertOne({
      _id: repo,
      url: "demo:traceflow",
      demo: true,
    });
    await Analysis.collection.insertOne({
      _id: analysis,
      repositoryId: repo,
      status: "complete",
    });
    await File.collection.insertOne({
      analysisId: analysis,
      path: "old.py",
      content: "private",
    });
    await Issue.collection.insertOne({ repositoryId: repo, title: "private" });
    await ArchiveFile.collection.insertOne({
      repositoryId: repo,
      path: "old.py",
      content: "private",
    });
    expect((await api.get("/api/dashboard")).body.data).toMatchObject({
      repositories: 0,
      openIssues: 0,
      recent: [],
    });
    expect((await api.get("/api/analyses/" + analysis)).status).toBe(404);
    expect((await api.get("/api/repositories/" + repo)).status).toBe(404);
    expect((await assignLegacy(String(repo), userId, false)).counts).toEqual({
      analyses: 1,
      files: 1,
      archivefiles: 1,
      issues: 1,
    });
    expect((await api.post("/api/repositories/demo")).body.data._id).not.toBe(
      String(repo),
    );
    await expect(assignLegacy(String(repo), userId, false)).rejects.toThrow(
      "already has this URL",
    );
    expect(
      await Repository.collection.countDocuments({
        _id: repo,
        userId: { $exists: false },
      }),
    ).toBe(1);
  }, 15000);
});
test("limits repeated login attempts", async () => {
  const attempts = await Promise.all(
    Array.from({ length: 11 }, () => agent().post("/api/auth/login").send({})),
  );
  expect(attempts.some((result) => result.status === 429)).toBe(true);
});
