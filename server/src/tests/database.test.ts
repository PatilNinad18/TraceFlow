import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { account } from "./session-fixture.js";
import { User, RefreshSession } from "../models/auth.js";
import {
  Repository,
  Analysis,
  File,
  Issue,
  ArchiveFile,
} from "../models/index.js";
import { storedZip } from "./zip-fixture.js";
import * as engine from "../analysis/engine.js";
import { NotImplementedError } from "../utils/errors.js";
import { connectTestDatabase, closeTestDatabase } from "./test-database.js";
vi.mock("../services/password-check.js", () => ({ checkPassword: vi.fn() }));
const uri = process.env.TEST_MONGODB_URI;
describe.skipIf(!uri)("MongoDB-backed API workflows", () => {
  let dbName: string | undefined;
  let api: Awaited<ReturnType<typeof account>>["api"];
  let userId: string;
  beforeAll(async () => {
    dbName = await connectTestDatabase(uri!);
    await Promise.all([User.init(), RefreshSession.init(), Repository.init()]);
    ({ api, userId } = await account());
  });
  afterAll(async () => {
    if (dbName) await closeTestDatabase(dbName);
  });
  test("uploads, processes, revisits and deletes an actual ZIP repository", async () => {
    const zip = storedZip({
      "tsconfig.json": '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}',
      "src/a.ts": 'import "@/b";',
      "src/b.ts": 'import "./a.js";',
      "python/a.py": "from . import b",
      "python/b.py": "from . import a",
    });
    const imported = await api
      .post("/api/repositories/archive?name=project.zip")
      .set("Content-Type", "application/zip")
      .send(zip);
    expect(imported.status).toBe(201);
    expect(imported.body.data.source).toBe("archive");
    const repositoryId = imported.body.data._id;
    expect(await ArchiveFile.countDocuments({ repositoryId })).toBe(5);
    const started = await api.post(
      `/api/repositories/${repositoryId}/analyses/start`,
    );
    expect(started.status).toBe(202);
    expect(started.body.data.status).toBe("running");
    const analysisId = started.body.data._id;
    let status = await api.get(`/api/analyses/${analysisId}/status`);
    for (let i = 0; i < 200 && status.body.data.status === "running"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      status = await api.get(`/api/analyses/${analysisId}/status`);
    }
    expect(status.body.data.status).toBe("complete");
    expect(status.body.data.stage).toBe("complete");
    expect(status.body.data.edgeCount).toBe(4);
    expect(status.body.data.cycleCount).toBe(2);
    expect(await File.countDocuments({ analysisId })).toBe(4);
    const impact = await api
      .get(`/api/analyses/${analysisId}/impact`)
      .query({ path: "python/a.py" });
    expect(impact.body.data).toMatchObject({
      direct: ["python/b.py"],
      maxDepth: 1,
    });
    // Older archives lacked configuration and non-JS/TS files; re-upload restores missing entries.
    await ArchiveFile.deleteMany({
      repositoryId,
      path: { $in: ["tsconfig.json", "python/a.py", "python/b.py"] },
    });
    const restored = await api
      .post("/api/repositories/archive?name=project.zip")
      .set("Content-Type", "application/zip")
      .send(zip);
    expect(restored.body.data._id).toBe(repositoryId);
    expect(await ArchiveFile.countDocuments({ repositoryId })).toBe(5);
    const repeated = await api.post(
      `/api/repositories/${repositoryId}/analyze`,
    );
    expect(repeated.body.data.status).toBe("complete");
    expect(repeated.body.data.edgeCount).toBe(4);
    expect(await Analysis.countDocuments({ repositoryId })).toBe(2);
    expect((await api.delete(`/api/repositories/${repositoryId}`)).status).toBe(
      200,
    );
    expect(await ArchiveFile.countDocuments({ repositoryId })).toBe(0);
  }, 20_000);
  test.each(["complete", "incomplete"])(
    "imports a public repo and persists a %s snapshot",
    async (status) => {
      const sourceA = 'import "@/b";';
      const sourceB = 'import "./a.js";';
      const config = '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}';
      const pyA = "from . import helper";
      const pyB = "def help(): pass";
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
                {
                  path: "tsconfig.json",
                  type: "blob",
                  size: Buffer.byteLength(config),
                  sha: "blob-config",
                },
                {
                  path: "python/main.py",
                  type: "blob",
                  size: Buffer.byteLength(pyA),
                  sha: "blob-py-a",
                },
                {
                  path: "python/helper.py",
                  type: "blob",
                  size: Buffer.byteLength(pyB),
                  sha: "blob-py-b",
                },
                {
                  path: "python/.venv/skip.py",
                  type: "blob",
                  size: 1,
                  sha: "skip",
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
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              content: Buffer.from(config).toString("base64"),
              encoding: "base64",
            }),
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              content: Buffer.from(pyA).toString("base64"),
              encoding: "base64",
            }),
          ),
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              content: Buffer.from(pyB).toString("base64"),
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
        const response = await api
          .post("/api/repositories")
          .send({ url: `https://github.com/test/example-${status}` });
        expect(response.status).toBe(201);
        const id = response.body.data._id;
        const analyzed = await api.post("/api/repositories/" + id + "/analyze");
        expect(analyzed.status).toBe(201);
        expect(analyzed.body.data.status).toBe(status);
        const analysisId = analyzed.body.data._id;
        expect(await File.countDocuments({ analysisId })).toBe(4);
        const dependencies = await api.get(
          `/api/analyses/${analysisId}/dependencies`,
        );
        const cycles = await api.get(`/api/analyses/${analysisId}/cycles`);
        if (status === "incomplete") {
          expect(dependencies.status).toBe(409);
          expect(cycles.status).toBe(409);
          return;
        }
        expect(dependencies.status).toBe(200);
        expect(dependencies.body.data).toEqual([
          { source: "src/a.js", target: "src/b.js" },
          { source: "src/b.js", target: "src/a.js" },
          { source: "python/main.py", target: "python/helper.py" },
        ]);
        expect(cycles.status).toBe(200);
        expect(cycles.body.data).toEqual([
          { path: ["src/a.js", "src/b.js", "src/a.js"], length: 2 },
        ]);
        const impact = await api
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
      userId,
      url: "https://github.com/test/private-after-import",
      name: "private-after-import",
      owner: "test",
      branch: "main",
    });
    const mock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ private: true })));
    try {
      const result = await api.post(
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
    const demo = await api.post("/api/repositories/demo");
    expect(demo.status).toBe(201);
    const id = demo.body.data._id;
    expect(demo.body.data).toMatchObject({
      owner: "Tracelyt",
      name: "tracelyt-sample",
    });
    await Repository.updateOne(
      { _id: id },
      { owner: "TraceFlow", name: "traceflow-sample" },
    );
    const listed = await api.get("/api/repositories");
    expect(
      listed.body.data.find((repo: { _id: string }) => repo._id === id),
    ).toMatchObject({ owner: "Tracelyt", name: "tracelyt-sample" });
    const detail = await api.get(`/api/repositories/${id}`);
    expect(detail.body.data).toMatchObject({
      owner: "Tracelyt",
      name: "tracelyt-sample",
    });
    const reloaded = await api.post("/api/repositories/demo");
    expect(reloaded.body.data._id).toBe(id);
    expect(await Analysis.countDocuments({ repositoryId: id })).toBe(1);
    const history = await api.get("/api/repositories/" + id + "/analyses");
    const analysisId = history.body.data[0]._id;
    expect(history.body.data[0].status).toBe("complete");
    expect(
      (
        await api
          .get("/api/analyses/" + analysisId + "/impact")
          .query({ path: "src/config.js" })
      ).body.data.maxDepth,
    ).toBe(3);
    const issue = await api.post("/api/issues").send({
      repositoryId: id,
      title: "Investigate config",
      priority: "High",
      description: "Check deployment",
      files: ["src/config.js"],
    });
    expect(issue.status).toBe(201);
    const issueId = issue.body.data._id;
    const update = await api
      .patch("/api/issues/" + issueId)
      .send({ status: "Resolved" });
    expect(update.body.data.priority).toBe("High");
    expect(update.body.data.description).toBe("Check deployment");
    expect((await api.delete("/api/issues/" + issueId)).status).toBe(200);
    expect(await Issue.findById(issueId)).toBeNull();
    expect((await api.delete("/api/repositories/" + id)).status).toBe(200);
    expect(await Repository.findById(id)).toBeNull();
    expect(await Analysis.countDocuments({ repositoryId: id })).toBe(0);
    expect(await File.countDocuments({ analysisId })).toBe(0);
  });
});
