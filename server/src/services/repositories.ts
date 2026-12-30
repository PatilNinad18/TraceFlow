import {
  Repository,
  Analysis,
  File,
  Issue,
  ArchiveFile,
} from "../models/index.js";
import { metadata, sources } from "./github.js";
import { analyze } from "../analysis/engine.js";
import { isResolutionConfig } from "../analysis/languages.js";
import { demoFiles, demoEdges, demoCycles } from "./demo.js";
import { HttpError, NotImplementedError } from "../utils/errors.js";
import type { AnalysisStage } from "../analysis/types.js";
const activeRuns = new Set<string>();
const demoBrand = { name: "tracelyt-sample", owner: "Tracelyt" };
export async function getRepository(userId: string, id: string) {
  const repo = await Repository.findOne({ _id: id, userId });
  if (!repo) throw new HttpError(404, "Repository not found");
  repo.$where = { userId: repo.userId };
  if (repo.demo) repo.set(demoBrand);
  return repo;
}
export async function importRepository(userId: string, url: string) {
  const existing = await Repository.findOne({ userId, url });
  if (existing) return existing;
  const info = await metadata(url);
  return Repository.findOneAndUpdate(
    { userId, url },
    { $setOnInsert: { ...info, userId } },
    { upsert: true, returnDocument: "after" },
  );
}
export async function createDemo(userId: string) {
  const repo = await Repository.findOneAndUpdate(
    { userId, url: "demo:traceflow" },
    {
      url: "demo:traceflow",
      ...demoBrand,
      description: "Predetermined demonstration fixture",
      branch: "main",
      demo: true,
    },
    { upsert: true, returnDocument: "after" },
  );
  if (!(await Analysis.exists({ userId, repositoryId: repo.id })))
    await runAnalysis(userId, repo.id);
  return repo;
}
async function createRun(userId: string, id: string) {
  id = id.toLowerCase();
  const repo = await getRepository(userId, id);
  const key = userId + ":" + id;
  if (activeRuns.has(key))
    throw new HttpError(
      409,
      "An analysis is already running for this repository",
    );
  activeRuns.add(key);
  try {
    await Analysis.updateMany(
      { userId, repositoryId: id, status: "running" },
      {
        $set: {
          status: "failed",
          message: "Previous analysis was interrupted",
        },
      },
    );
    const result = await Analysis.create({
      userId,
      repositoryId: id,
      status: "running",
      stage: "fetching",
    });
    result.$where = { userId: result.userId };
    return { repo, result, userId, key };
  } catch (error) {
    activeRuns.delete(key);
    throw error;
  }
}

async function executeRun({
  repo,
  result,
  userId,
  key,
}: Awaited<ReturnType<typeof createRun>>) {
  const stage = async (value: AnalysisStage) => {
    result.stage = value;
    await result.save();
  };
  try {
    if (!repo.demo && repo.source !== "archive") {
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
      : repo.source === "archive"
        ? {
            sha: repo.url.slice("archive:".length),
            files: (
              await ArchiveFile.find({ userId, repositoryId: repo.id })
                .select("path size content -_id")
                .lean()
            ).map((file) => ({
              path: file.path,
              size: file.size,
              content: file.content ?? "",
            })),
          }
        : await sources(
            {
              owner: repo.owner!,
              name: repo.name!,
              branch: repo.branch!,
            },
            async (scanned, total) => {
              result.scannedFiles = scanned;
              result.totalFiles = total;
              await stage("scanning");
            },
          );
    const files = input.files.filter((file) => !isResolutionConfig(file.path));
    const configs = input.files.filter((file) => isResolutionConfig(file.path));
    if (repo.source === "archive" || repo.demo) {
      result.scannedFiles = files.length;
      result.totalFiles = files.length;
      await stage("scanning");
    }
    result.sha = input.sha;
    if (!files.length)
      throw new HttpError(
        422,
        repo.source === "archive"
          ? "Uploaded archive source is unavailable"
          : "Repository contains no supported source files",
      );
    await File.insertMany(
      files.map((f) => ({ ...f, userId, analysisId: result.id })),
    );
    result.fileCount = files.length;
    const graph = repo.demo
      ? { edges: demoEdges, cycles: demoCycles, imports: {} }
      : await analyze(files, stage, configs);
    await stage("preparing");
    if (Buffer.byteLength(JSON.stringify(graph)) > 8_000_000) {
      throw new HttpError(
        422,
        "Dependency graph exceeds snapshot storage limits",
      );
    }
    for (const [path, imports] of Object.entries(graph.imports))
      await File.updateOne(
        { userId, analysisId: result.id, path },
        { imports },
      );
    result.set({
      edges: graph.edges,
      cycles: graph.cycles,
      edgeCount: graph.edges.length,
      cycleCount: graph.cycles.length,
      status: "complete",
      stage: "complete",
    });
  } catch (error) {
    result.status =
      error instanceof NotImplementedError ? "incomplete" : "failed";
    result.message =
      error instanceof HttpError
        ? error.message
        : "Analysis could not be completed";
  }
  try {
    return await result.save();
  } finally {
    activeRuns.delete(key);
  }
}

export async function runAnalysis(userId: string, id: string) {
  return executeRun(await createRun(userId, id));
}

/** Start a snapshot and let clients follow its persisted stage through the status endpoint. */
export async function startAnalysis(userId: string, id: string) {
  const run = await createRun(userId, id);
  const snapshot = run.result.toObject();
  void executeRun(run).catch(() =>
    console.error("Unable to persist analysis result", run.result.id),
  );
  return snapshot;
}
export async function deleteRepository(userId: string, id: string) {
  id = id.toLowerCase();
  const repo = await getRepository(userId, id);
  const key = userId + ":" + id;
  if (activeRuns.has(key))
    throw new HttpError(
      409,
      "Wait for the running analysis before deleting this repository",
    );
  activeRuns.add(key);
  try {
    const analyses = await Analysis.find({ userId, repositoryId: id }).select(
      "_id",
    );
    await File.deleteMany({
      userId,
      analysisId: { $in: analyses.map((a) => a._id) },
    });
    await Analysis.deleteMany({ userId, repositoryId: id });
    await Issue.deleteMany({ userId, repositoryId: id });
    if (repo.source === "archive")
      await ArchiveFile.deleteMany({ userId, repositoryId: id });
    await Repository.deleteOne({ _id: id, userId });
  } finally {
    activeRuns.delete(key);
  }
}
export async function listRepositories(userId: string) {
  const repos = await Repository.find({ userId })
    .sort({ updatedAt: -1 })
    .lean();
  return Promise.all(
    repos.map(async (repo) => ({
      ...repo,
      ...(repo.demo ? demoBrand : {}),
      latest: await Analysis.findOne({ userId, repositoryId: repo._id })
        .sort({ createdAt: -1 })
        .select("-edges -cycles")
        .lean(),
    })),
  );
}
