import { z } from "zod";
import mongoose from "mongoose";
import { Analysis, File, Issue } from "../models/index.js";
import { asyncRoute as route, ok } from "../middleware/http.js";
import {
  idSchema,
  repositoryInput,
  pageSchema,
} from "../validators/repository.js";
import {
  issueInput,
  issueUpdate,
  issueCategory,
} from "../validators/issues.js";
import {
  createDemo,
  deleteRepository,
  getRepository,
  importRepository,
  listRepositories,
  runAnalysis,
  startAnalysis,
} from "../services/repositories.js";
import { importArchive } from "../services/archive.js";
import { getAnalysis, getFileDetail, getImpact } from "../services/analyses.js";
import { HttpError } from "../utils/errors.js";

const pathQuery = z.object({ path: z.string().min(1).max(1024) });
export const health = route((_req, res) =>
  ok(
    res,
    {
      status:
        mongoose.connection.readyState === 1 ? "ok" : "database unavailable",
    },
    mongoose.connection.readyState === 1 ? 200 : 503,
  ),
);
export const dashboard = route(async (_req, res) => {
  const repos = await listRepositories(res.locals.userId);
  const recent = await Analysis.find({ userId: res.locals.userId })
    .sort({ createdAt: -1 })
    .limit(10)
    .select("-edges -cycles");
  const latest = repos.map((r) => r.latest).filter(Boolean);
  ok(res, {
    repositories: repos.length,
    files: latest.reduce((n, a) => n + (a?.fileCount || 0), 0),
    dependencies: latest.reduce((n, a) => n + (a?.edgeCount || 0), 0),
    cycles: latest.reduce((n, a) => n + (a?.cycleCount || 0), 0),
    openIssues: await Issue.countDocuments({
      userId: res.locals.userId,
      status: { $ne: "Resolved" },
    }),
    recent,
    repos,
  });
});
export const createDemoRepository = route(async (_req, res) =>
  ok(res, await createDemo(res.locals.userId), 201),
);
export const createRepository = route(async (req, res) =>
  ok(
    res,
    await importRepository(
      res.locals.userId,
      repositoryInput.parse(req.body).url,
    ),
    201,
  ),
);
export const createArchiveRepository = route(async (req, res) => {
  const name = z
    .string()
    .trim()
    .min(5)
    .max(180)
    .regex(/^[^/\\\x00]+\.zip$/i, "Choose a ZIP archive")
    .parse(req.query.name);
  if (!Buffer.isBuffer(req.body))
    throw new HttpError(
      415,
      "Upload a ZIP archive with application/zip content type",
    );
  ok(res, await importArchive(res.locals.userId, name, req.body), 201);
});
export const getRepositories = route(async (_req, res) =>
  ok(res, await listRepositories(res.locals.userId)),
);
export const repositoryDetail = route(async (req, res) =>
  ok(
    res,
    await getRepository(res.locals.userId, idSchema.parse(req.params.id)),
  ),
);
export const removeRepository = route(async (req, res) => {
  await deleteRepository(res.locals.userId, idSchema.parse(req.params.id));
  ok(res, { deleted: true });
});
export const analyzeRepository = route(async (req, res) =>
  ok(
    res,
    await runAnalysis(res.locals.userId, idSchema.parse(req.params.id)),
    201,
  ),
);
export const startRepositoryAnalysis = route(async (req, res) =>
  ok(
    res,
    await startAnalysis(res.locals.userId, idSchema.parse(req.params.id)),
    202,
  ),
);
export const analysisStatus = route(async (req, res) => {
  const analysis = await Analysis.findOne({
    userId: res.locals.userId,
    _id: idSchema.parse(req.params.id),
  }).select("-edges -cycles");
  if (!analysis) throw new HttpError(404, "Analysis not found");
  ok(res, analysis);
});
export const repositoryAnalyses = route(async (req, res) => {
  const id = idSchema.parse(req.params.id);
  await getRepository(res.locals.userId, id);
  const { page, limit } = pageSchema.parse(req.query);
  ok(
    res,
    await Analysis.find({ userId: res.locals.userId, repositoryId: id })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select("-edges -cycles"),
  );
});
export const analysisDetail = route(async (req, res) =>
  ok(res, await getAnalysis(res.locals.userId, idSchema.parse(req.params.id))),
);
export const analysisFiles = route(async (req, res) => {
  const id = idSchema.parse(req.params.id);
  await getAnalysis(res.locals.userId, id);
  const { page, limit } = pageSchema.parse(req.query);
  ok(
    res,
    await File.find({ userId: res.locals.userId, analysisId: id })
      .select("-content -imports")
      .sort({ path: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
  );
});
export const analysisFile = route(async (req, res) =>
  ok(
    res,
    await getFileDetail(
      res.locals.userId,
      idSchema.parse(req.params.id),
      pathQuery.parse(req.query).path,
    ),
  ),
);
export const analysisDependencies = route(async (req, res) => {
  const a = await getAnalysis(res.locals.userId, idSchema.parse(req.params.id));
  if (a.status !== "complete")
    throw new HttpError(409, a.message || "Analysis unavailable");
  ok(res, a.edges);
});
export const analysisCycles = route(async (req, res) => {
  const a = await getAnalysis(res.locals.userId, idSchema.parse(req.params.id));
  if (a.status !== "complete")
    throw new HttpError(409, a.message || "Analysis unavailable");
  ok(res, a.cycles);
});
export const analysisImpact = route(async (req, res) =>
  ok(
    res,
    await getImpact(
      res.locals.userId,
      idSchema.parse(req.params.id),
      pathQuery.parse(req.query).path,
    ),
  ),
);
export const createIssue = route(async (req, res) => {
  const input = issueInput.parse(req.body);
  await getRepository(res.locals.userId, input.repositoryId);
  ok(res, await Issue.create({ ...input, userId: res.locals.userId }), 201);
});
export const listIssues = route(async (req, res) => {
  const query = z
    .object({
      repositoryId: idSchema.optional(),
      status: z.enum(["Open", "In Progress", "Resolved"]).optional(),
      priority: z.enum(["Low", "Medium", "High", "Critical"]).optional(),
      category: issueCategory.optional(),
      search: z.string().max(200).optional(),
    })
    .parse(req.query);
  const { search, category, ...filter } = query;
  if (filter.repositoryId)
    await getRepository(res.locals.userId, filter.repositoryId);
  const { page, limit } = pageSchema.parse(req.query);
  ok(
    res,
    await Issue.find({
      ...filter,
      userId: res.locals.userId,
      ...(category === "General"
        ? {
            $and: [
              {
                $or: [
                  { category: "General" },
                  { category: { $exists: false } },
                ],
              },
            ],
          }
        : category
          ? { category }
          : {}),
      ...(search
        ? {
            title: {
              $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
              $options: "i",
            },
          }
        : {}),
    })
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  );
});
export const issueDetail = route(async (req, res) => {
  const issue = await Issue.findOne({
    _id: idSchema.parse(req.params.id),
    userId: res.locals.userId,
  });
  if (!issue) throw new HttpError(404, "Issue not found");
  ok(res, issue);
});
export const updateIssue = route(async (req, res) => {
  const issue = await Issue.findOneAndUpdate(
    { _id: idSchema.parse(req.params.id), userId: res.locals.userId },
    issueUpdate.parse(req.body),
    { returnDocument: "after" },
  );
  if (!issue) throw new HttpError(404, "Issue not found");
  ok(res, issue);
});
export const deleteIssue = route(async (req, res) => {
  if (
    !(await Issue.findOneAndDelete({
      _id: idSchema.parse(req.params.id),
      userId: res.locals.userId,
    }))
  )
    throw new HttpError(404, "Issue not found");
  ok(res, { deleted: true });
});
