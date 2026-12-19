import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { Repository, Analysis, File, Issue } from "../models/index.js";
import * as engine from "../analysis/engine.js";
import { NotImplementedError } from "../utils/errors.js";
import { connectTestDatabase, closeTestDatabase } from "./test-database.js";
const uri = process.env.TEST_MONGODB_URI;
describe.skipIf(!uri)("MongoDB-backed API workflows", () => {
  let dbName: string | undefined;
  beforeAll(async () => {
    dbName = await connectTestDatabase(uri!);
  });
  afterAll(async () => {
    if (dbName) await closeTestDatabase(dbName);
  });
  test.each(["complete", "incomplete"])(
    "imports a public repo and persists a %s snapshot",
    async (status) => {
      const sourceA = 'import "./b";';
      const sourceB = 'import "./a.js";';
      const metadata = () =>
        new Response(
          JSON.stringify({
            name: `example-${status}`,
            owner: { login: "test" },
            description: "Example",
            default_branch: "main",
            private: false,
          }),
        );
      const mock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(metadata())
        .mockResolvedValueOnce(metadata())
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              sha: "commit",
              commit: { tree: { sha: "tree" } },
            }),
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              truncated: false,
              tree: [
                {
                  path: "src/a.js",
                  type: "blob",
                  size: Buffer.byteLength(sourceA),
                  sha: "blob-a",
                },
                {
                  path: "src/b.js",
                  type: "blob",
                  size: Buffer.byteLength(sourceB),
                  sha: "blob-b",
                },
              ],
            }),
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              content: Buffer.from(sourceA).toString("base64"),
              encoding: "base64",
            }),
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              content: Buffer.from(sourceB).toString("base64"),
              encoding: "base64",
            }),
          ),
        );
      const unavailable =
        status === "incomplete"
          ? vi.spyOn(engine, "analyze").mockImplementationOnce(() => {
              throw new NotImplementedError("Analysis stage");
            })
          : undefined;
      try {
        const response = await request(app)
          .post("/api/repositories")
          .send({ url: `https://github.com/test/example-${status}` });
        expect(response.status).toBe(201);
        const id = response.body.data._id;
        const analyzed = await request(app).post(
          "/api/repositories/" + id + "/analyze",
        );
        expect(analyzed.status).toBe(201);
        expect(analyzed.body.data.status).toBe(status);
        const analysisId = analyzed.body.data._id;
        expect(await File.countDocuments({ analysisId })).toBe(2);
        const dependencies = await request(app).get(
          `/api/analyses/${analysisId}/dependencies`,
        );
        const cycles = await request(app).get(
          `/api/analyses/${analysisId}/cycles`,
        );
        if (status === "incomplete") {
          expect(dependencies.status).toBe(409);
          expect(cycles.status).toBe(409);
          return;
        }
        expect(dependencies.status).toBe(200);
        expect(dependencies.body.data).toEqual([
          { source: "src/a.js", target: "src/b.js" },
          { source: "src/b.js", target: "src/a.js" },
        ]);
        expect(cycles.status).toBe(200);
        expect(cycles.body.data).toEqual([
          { path: ["src/a.js", "src/b.js", "src/a.js"], length: 2 },
        ]);
        const impact = await request(app)
          .get(`/api/analyses/${analysisId}/impact`)
          .query({ path: "src/a.js" });
        expect(impact.status).toBe(200);
        expect(impact.body.data).toEqual({
          file: "src/a.js",
          direct: ["src/b.js"],
          transitive: [],
          depths: { "src/b.js": 1 },
          maxDepth: 1,
        });
      } finally {
        unavailable?.mockRestore();
        mock.mockRestore();
      }
    },
  );
  test("rejects reanalysis when an imported repository becomes private", async () => {
    const repository = await Repository.create({
      url: "https://github.com/test/private-after-import",
      name: "private-after-import",
      owner: "test",
      branch: "main",
    });
    const mock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ private: true })));
    try {
      const result = await request(app).post(
        `/api/repositories/${repository.id}/analyze`,
      );
      expect(result.status).toBe(201);
      expect(result.body.data.status).toBe("failed");
      expect(result.body.data.message).toBe(
        "Only public repositories are supported",
      );
      expect(mock).toHaveBeenCalledTimes(1);
      expect(
        await File.countDocuments({ analysisId: result.body.data._id }),
      ).toBe(0);
    } finally {
      mock.mockRestore();
    }
  });
  test("sample, issue CRUD, analysis history and cascade deletion persist", async () => {
    const demo = await request(app).post("/api/repositories/demo");
    expect(demo.status).toBe(201);
    const id = demo.body.data._id;
    const history = await request(app).get(
      "/api/repositories/" + id + "/analyses",
    );
    const analysisId = history.body.data[0]._id;
    expect(history.body.data[0].status).toBe("complete");
    expect(
      (
        await request(app)
          .get("/api/analyses/" + analysisId + "/impact")
          .query({ path: "src/config.js" })
      ).body.data.maxDepth,
    ).toBe(3);
    const issue = await request(app)
      .post("/api/issues")
      .send({
        repositoryId: id,
        title: "Investigate config",
        priority: "High",
        description: "Check deployment",
        files: ["src/config.js"],
      });
    expect(issue.status).toBe(201);
    const issueId = issue.body.data._id;
    const update = await request(app)
      .patch("/api/issues/" + issueId)
      .send({ status: "Resolved" });
    expect(update.body.data.priority).toBe("High");
    expect(update.body.data.description).toBe("Check deployment");
    expect((await request(app).delete("/api/issues/" + issueId)).status).toBe(
      200,
    );
    expect(await Issue.findById(issueId)).toBeNull();
    expect((await request(app).delete("/api/repositories/" + id)).status).toBe(
      200,
    );
    expect(await Repository.findById(id)).toBeNull();
    expect(await Analysis.countDocuments({ repositoryId: id })).toBe(0);
    expect(await File.countDocuments({ analysisId })).toBe(0);
  });
});
