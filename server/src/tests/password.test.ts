import { createHash } from "node:crypto";
import { hash } from "bcryptjs";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { User } from "../models/auth.js";
import { checkPassword } from "../services/password-check.js";
import { agent } from "./session-fixture.js";
import { connectTestDatabase, closeTestDatabase } from "./test-database.js";

const register = (password: string, email = "new@example.test") =>
  agent().post("/api/auth/signup").send({
    email,
    name: "Test",
    password,
    confirmPassword: password,
  });
const login = (email: string, password: string) =>
  agent().post("/api/auth/login").send({ email, password });
const digest = (text: string) =>
  createHash("sha1").update(text).digest("hex").toUpperCase();

afterEach(() => vi.restoreAllMocks());

test("rejects seven characters and common choices before any breach lookup", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("Unexpected lookup"));
  for (const value of ["1234567", "😀".repeat(7), "Password123!"]) {
    const result = await register(value);
    expect(result.status).toBe(400);
    expect(result.body.error.message).toMatch(/at least 8|too common/);
  }
  for (const value of ["12345678", "qwerty123"]) {
    await expect(checkPassword(value)).rejects.toMatchObject({
      status: 400, message: expect.stringContaining("too common"),
    });
  }
  expect(fetch).not.toHaveBeenCalled();
});

test("rejects a breached password and sends only the padded five-digit hash range request", async () => {
  const value = "Test phrase with a known breach";
  const sha = digest(value);
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      new Response("0".repeat(35) + ":0\r\n" + sha.slice(5) + ":7\r\n"),
    );
  const result = await register(value);
  expect(result.status).toBe(400);
  expect(result.body.error.message).toContain("data breach");
  expect(fetch).toHaveBeenCalledWith(
    "https://api.pwnedpasswords.com/range/" + sha.slice(0, 5),
    expect.objectContaining({
      headers: expect.objectContaining({ "Add-Padding": "true" }),
    }),
  );
  expect(JSON.stringify(fetch.mock.calls)).not.toContain(value);
  expect(JSON.stringify(fetch.mock.calls)).not.toContain(sha.slice(5));
});

test("unavailable or malformed breach checks block registration with a retry message", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(new Response("unexpected response"));
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await register("a unique test phrase");
    expect(result.status).toBe(503);
    expect(result.body.error.message).toContain("Please try again");
  }
});

const uri = process.env.TEST_MONGODB_URI;
describe.skipIf(!uri)("password persistence", () => {
  let database: string;
  beforeAll(async () => {
    database = await connectTestDatabase(uri!);
  });
  afterAll(async () => {
    if (database) await closeTestDatabase(database);
  });

  test("accepts eight characters and ignores zero-count padding", async () => {
    const value = "R3d!Fox9";
    const email = "short@example.test";
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(digest(value).slice(5) + ":0"));
    expect((await register(value, email)).status).toBe(201);
    expect((await login(email, value)).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
  }, 15000);

  test("preserves long Unicode passwords and distinguishes suffixes beyond byte 72", async () => {
    const value = "é".repeat(1023) + "a";
    const email = "long@example.test";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("0".repeat(35) + ":1"),
    );
    expect((await register(value, email)).status).toBe(201);
    expect((await login(email, value)).status).toBe(200);
    expect((await login(email, value.slice(0, -1) + "b")).status).toBe(401);
    expect((await register(value + "x")).status).toBe(400);
    const user = await User.findOne({ email }).select("+passwordHash");
    expect(user?.passwordHash).toMatch(/^bcrypt-sha384-v1:\$2[aby]\$12\$/);
    expect(user?.toJSON()).not.toHaveProperty("passwordHash");
  }, 15000);

  test("existing bcrypt accounts can log in without a breach check or password reset", async () => {
    const value = "password1234";
    const email = "legacy@example.test";
    const passwordHash = await hash(value, 12);
    await User.create({ name: "Legacy", email, passwordHash });
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("offline"));
    expect((await login(email, value)).status).toBe(200);
    expect((await login(email, value + "x".repeat(72))).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
    expect(
      (await User.findOne({ email }).select("+passwordHash"))?.passwordHash,
    ).toBe(passwordHash);
  }, 15000);
});
