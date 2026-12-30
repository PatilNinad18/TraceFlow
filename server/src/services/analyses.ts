import { Analysis, File } from "../models/index.js";
import { HttpError } from "../utils/errors.js";
import { getRepository } from "./repositories.js";
import { demoImpact, demoEdges } from "./demo.js";
import { analyzeImpact } from "../analysis/impact-analyzer.js";
export async function getAnalysis(userId: string, id: string) {
  const analysis = await Analysis.findOne({ _id: id, userId });
  if (!analysis) throw new HttpError(404, "Analysis not found");
  return analysis;
}
export async function getFile(userId: string, id: string, path: string) {
  await getAnalysis(userId, id);
  const file = await File.findOne({ userId, analysisId: id, path }).lean();
  if (!file) throw new HttpError(404, "Source file not found");
  return file;
}
export async function getImpact(userId: string, id: string, path: string) {
  const analysis = await getAnalysis(userId, id);
  await getFile(userId, id, path);
  if (analysis.status !== "complete")
    throw new HttpError(
      409,
      "Analysis results are unavailable: " + analysis.status,
    );
  const repo = await getRepository(userId, String(analysis.repositoryId));
  return repo.demo
    ? demoImpact(path)
    : analyzeImpact(
        path,
        analysis.edges.map((e) => ({ source: e.source!, target: e.target! })),
      );
}
export async function getFileDetail(userId: string, id: string, path: string) {
  const file = await getFile(userId, id, path);
  const analysis = await getAnalysis(userId, id);
  const repo = await getRepository(userId, String(analysis.repositoryId));
  const edges = repo.demo ? demoEdges : analysis.edges;
  return {
    ...file,
    imports: repo.demo
      ? edges
          .filter((e) => e.source === path)
          .map((e) => ({ specifier: e.target, kind: "import" }))
      : file.imports,
    dependencies: edges.filter((e) => e.source === path).map((e) => e.target),
    dependents: edges.filter((e) => e.target === path).map((e) => e.source),
  };
}
