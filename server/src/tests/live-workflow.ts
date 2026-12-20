import assert from "node:assert/strict";
import request from "supertest";
import { app } from "../app.js";
import { githubUrl } from "../validators/repository.js";
import { connectTestDatabase, closeTestDatabase } from "./test-database.js";
import type { Cycle, Edge, Impact } from "../analysis/types.js";

async function verify() {
  const url = githubUrl.parse(process.argv[2]);
  const uri = process.env.TEST_MONGODB_URI;
  if (!uri)
    throw new Error(
      "Set TEST_MONGODB_URI to a dedicated local MongoDB instance",
    );
  const dbName = await connectTestDatabase(uri);
  const api = request(app);
  try {
    const imported = await api.post("/api/repositories").send({ url });
    assert.equal(imported.status, 201, imported.body.error?.message);
    const repoId = imported.body.data._id;
    const analyzed = await api.post(
      `/api/repositories/${repoId}/analyses/start`,
    );
    assert.equal(analyzed.status, 202, analyzed.body.error?.message);
    assert.equal(analyzed.body.data.status, "running");
    const observedStages = new Set<string>([analyzed.body.data.stage]);
    console.log(`Started analysis: ${analyzed.body.data.stage}`);
    let snapshot = analyzed.body.data;
    const deadline = Date.now() + 180_000;
    while (snapshot.status === "running" && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const status = await api.get(`/api/analyses/${snapshot._id}/status`);
      assert.equal(status.status, 200, status.body.error?.message);
      snapshot = status.body.data;
      if (snapshot.stage && !observedStages.has(snapshot.stage)) {
        observedStages.add(snapshot.stage);
        console.log(`Observed stage: ${snapshot.stage}`);
      }
    }
    assert.equal(snapshot.status, "complete", snapshot.message);
    assert.ok(
      snapshot.sha && snapshot.fileCount > 0,
      "Expected a commit and source files",
    );
    const base = `/api/analyses/${snapshot._id}`;
    const files = await api.get(`${base}/files?limit=1000`);
    const dependencies = await api.get(`${base}/dependencies`);
    const cycles = await api.get(`${base}/cycles`);
    assert.equal(files.status, 200);
    assert.equal(files.body.data.length, snapshot.fileCount);
    assert.equal(dependencies.status, 200);
    assert.equal(cycles.status, 200);
    const edges: Edge[] = dependencies.body.data;
    const paths: Cycle[] = cycles.body.data;
    assert.equal(edges.length, snapshot.edgeCount);
    assert.equal(paths.length, snapshot.cycleCount);
    const filePaths = new Set<string>(
      files.body.data.map((file: { path: string }) => file.path),
    );
    const edgeKeys = new Set(
      edges.map((edge) => JSON.stringify([edge.source, edge.target])),
    );
    for (const edge of edges)
      assert.ok(filePaths.has(edge.source) && filePaths.has(edge.target));
    for (const cycle of paths) {
      assert.equal(cycle.path[0], cycle.path.at(-1));
      assert.equal(cycle.length, cycle.path.length - 1);
      cycle.path
        .slice(1)
        .forEach((target, i) =>
          assert.ok(edgeKeys.has(JSON.stringify([cycle.path[i], target]))),
        );
    }
    const path = edges[0]?.target ?? files.body.data[0].path;
    const detail = await api.get(`${base}/file`).query({ path });
    const impact = await api.get(`${base}/impact`).query({ path });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.path, path);
    assert.equal(impact.status, 200);
    const result: Impact = impact.body.data;
    const direct = edges
      .filter((edge) => edge.target === path && edge.source !== path)
      .map((edge) => edge.source);
    assert.deepEqual([...result.direct].sort(), [...new Set(direct)].sort());
    assert.equal(result.depths[path], undefined);
    const issue = await api.post("/api/issues").send({
      repositoryId: repoId,
      title: "Live workflow verification",
      files: [path],
    });
    assert.equal(issue.status, 201, issue.body.error?.message);
    const issueId = issue.body.data._id;
    const updated = await api
      .patch(`/api/issues/${issueId}`)
      .send({ status: "Resolved", priority: "High" });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.status, "Resolved");
    assert.equal(updated.body.data.priority, "High");
    assert.equal((await api.delete(`/api/issues/${issueId}`)).status, 200);
    const history = await api.get(`/api/repositories/${repoId}/analyses`);
    assert.equal(history.status, 200);
    assert.equal(history.body.data[0]._id, snapshot._id);
    assert.equal(history.body.data[0].sha, snapshot.sha);
    console.log(
      JSON.stringify(
        {
          repository: url,
          sha: snapshot.sha,
          files: snapshot.fileCount,
          edges: edges.length,
          cycles: paths.length,
          observedStages: [...observedStages],
          impact: {
            file: path,
            direct: result.direct.length,
            transitive: result.transitive.length,
            maxDepth: result.maxDepth,
          },
          issueCrud: "passed",
          history: "passed",
        },
        null,
        2,
      ),
    );
  } finally {
    await closeTestDatabase(dbName);
  }
}

verify().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Live verification failed",
  );
  process.exitCode = 1;
});
