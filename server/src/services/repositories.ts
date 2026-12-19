import { Repository, Analysis, File, Issue } from "../models/index.js";
import { metadata, sources } from "./github.js";
import { analyze } from "../analysis/engine.js";
import { demoFiles, demoEdges, demoCycles } from "./demo.js";
import { HttpError, NotImplementedError } from "../utils/errors.js";
export async function getRepository(id: string) {
  const repo = await Repository.findById(id);
  if (!repo) throw new HttpError(404, "Repository not found");
  return repo;
}
export async function importRepository(url: string) {
  const existing = await Repository.findOne({ url });
  if (existing) return existing;
  return Repository.create(await metadata(url));
}
export async function createDemo() {
  const repo = await Repository.findOneAndUpdate(
    { url: "demo:traceflow" },
    {
      url: "demo:traceflow",
      name: "traceflow-sample",
      owner: "TraceFlow",
      description: "Predetermined demonstration fixture",
      branch: "main",
      demo: true,
    },
    { upsert: true, returnDocument: "after" },
  );
  if (!(await Analysis.exists({ repositoryId: repo.id })))
    await runAnalysis(repo.id);
  return repo;
}
export async function runAnalysis(id: string) {
  const repo = await getRepository(id);
  const result = await Analysis.create({ repositoryId: id, status: "running" });
  try {
    if (!repo.demo) {
      // Recheck visibility before every fetch and follow a renamed default branch.
      const current = await metadata(
        `https://github.com/${repo.owner}/${repo.name}`,
      );
      repo.set({
        name: current.name,
        owner: current.owner,
        description: current.description,
        branch: current.branch,
      });
      await repo.save();
    }
    const input = repo.demo
      ? { sha: "demo-fixture-v1", files: demoFiles }
      : await sources({
          owner: repo.owner!,
          name: repo.name!,
          branch: repo.branch!,
        });
    result.sha = input.sha;
    await File.insertMany(
      input.files.map((f) => ({ ...f, analysisId: result.id })),
    );
    result.fileCount = input.files.length;
    const graph = repo.demo
      ? { edges: demoEdges, cycles: demoCycles, imports: {} }
      : analyze(input.files);
    if (Buffer.byteLength(JSON.stringify(graph)) > 8_000_000) {
      throw new HttpError(
        422,
        "Dependency graph exceeds snapshot storage limits",
      );
    }
    for (const [path, imports] of Object.entries(graph.imports))
      await File.updateOne({ analysisId: result.id, path }, { imports });
    result.set({
      edges: graph.edges,
      cycles: graph.cycles,
      edgeCount: graph.edges.length,
      cycleCount: graph.cycles.length,
      status: "complete",
    });
  } catch (error) {
    result.status =
      error instanceof NotImplementedError ? "incomplete" : "failed";
    result.message =
      error instanceof HttpError
        ? error.message
        : "Analysis could not be completed";
  }
  return result.save();
}
export async function deleteRepository(id: string) {
  await getRepository(id);
  const analyses = await Analysis.find({ repositoryId: id }).select("_id");
  await File.deleteMany({ analysisId: { $in: analyses.map((a) => a._id) } });
  await Analysis.deleteMany({ repositoryId: id });
  await Issue.deleteMany({ repositoryId: id });
  await Repository.deleteOne({ _id: id });
}
export async function listRepositories() {
  const repos = await Repository.find().sort({ updatedAt: -1 }).lean();
  return Promise.all(
    repos.map(async (repo) => ({
      ...repo,
      latest: await Analysis.findOne({ repositoryId: repo._id })
        .sort({ createdAt: -1 })
        .select("-edges -cycles")
        .lean(),
    })),
  );
}
