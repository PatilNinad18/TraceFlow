import { afterEach, describe, expect, test, vi } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { githubUrl } from "../validators/repository.js";
import { metadata } from "../services/github.js";
import { Repository, Issue, Analysis, File } from "../models/index.js";
afterEach(() => vi.restoreAllMocks());
const id = "507f1f77bcf86cd799439011";
describe("validation", () => {
  test("accepts GitHub URLs only", () => {
    expect(githubUrl.parse("https://github.com/acme/tool.git")).toBe(
      "https://github.com/acme/tool",
    );
    expect(
      githubUrl.safeParse("https://github.com.evil.test/a/b").success,
    ).toBe(false);
  });
  test("rejects invalid ID and payload", async () => {
    expect((await request(app).get("/api/repositories/invalid")).status).toBe(
      400,
    );
    expect(
      (await request(app).post("/api/issues").send({ title: "" })).status,
    ).toBe(400);
  });
  test("missing repository", async () => {
    vi.spyOn(Repository, "findById").mockResolvedValueOnce(null);
    expect((await request(app).get("/api/repositories/" + id)).status).toBe(
      404,
    );
  });
});
describe("GitHub", () => {
  test("metadata maps response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          name: "tool",
          owner: { login: "acme" },
          description: "Tool",
          default_branch: "main",
          private: false,
        }),
        { status: 200 },
      ),
    );
    expect(await metadata("https://github.com/acme/tool")).toMatchObject({
      owner: "acme",
      branch: "main",
    });
  });
  test("rate limit and network error", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockRejectedValueOnce(new Error("offline"));
    await expect(metadata("https://github.com/a/b")).rejects.toMatchObject({
      status: 429,
    });
    await expect(metadata("https://github.com/a/b")).rejects.toMatchObject({
      status: 502,
    });
  });
});
describe("persistence orchestration", () => {
  test("returns saved cycles for a complete analysis", async () => {
    const cycles = [{ path: ["a.js", "b.js", "a.js"], length: 2 }];
    vi.spyOn(Analysis, "findById").mockResolvedValue({ status: "complete", cycles });
    const response = await request(app).get(`/api/analyses/${id}/cycles`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(cycles);
  });

  test("reports unavailable cycles for an incomplete analysis", async () => {
    const message = "Analysis is incomplete";
    vi.spyOn(Analysis, "findById").mockResolvedValue({ status: "incomplete", message });
    const response = await request(app).get(`/api/analyses/${id}/cycles`);
    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe(message);
  });

  test("issue missing", async () => {
    vi.spyOn(Issue, "findById").mockResolvedValue(null);
    expect((await request(app).get("/api/issues/" + id)).status).toBe(404);
  });
  test("issue update and deletion", async () => {
    vi.spyOn(Issue, "findByIdAndUpdate").mockResolvedValue({
      status: "Resolved",
    });
    vi.spyOn(Issue, "findByIdAndDelete").mockResolvedValue({ _id: id });
    expect(
      (
        await request(app)
          .patch("/api/issues/" + id)
          .send({ status: "Resolved" })
      ).body.data.status,
    ).toBe("Resolved");
    expect((await request(app).delete("/api/issues/" + id)).status).toBe(200);
  });
  test("repository deletion calls dependent cleanup", async () => {
    vi.spyOn(Repository, "findById").mockResolvedValue({ _id: id });
    const find = vi.spyOn(Analysis, "find");
    find.mockReturnValue({
      select: () => Promise.resolve([{ _id: id }]),
    } as unknown as ReturnType<typeof Analysis.find>);
    vi.spyOn(File, "deleteMany").mockResolvedValue({
      acknowledged: true,
      deletedCount: 1,
    });
    vi.spyOn(Analysis, "deleteMany").mockResolvedValue({
      acknowledged: true,
      deletedCount: 1,
    });
    vi.spyOn(Issue, "deleteMany").mockResolvedValue({
      acknowledged: true,
      deletedCount: 1,
    });
    vi.spyOn(Repository, "deleteOne").mockResolvedValue({
      acknowledged: true,
      deletedCount: 1,
    });
    expect((await request(app).delete("/api/repositories/" + id)).status).toBe(
      200,
    );
    expect(File.deleteMany).toHaveBeenCalled();
  });
});
