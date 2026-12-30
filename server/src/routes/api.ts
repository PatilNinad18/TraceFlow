import { Router, raw, json } from "express";
import rateLimit from "express-rate-limit";
import { auth, protect, secureRequests } from "./auth.js";
import { MAX_ARCHIVE_BYTES } from "../services/archive.js";
import {
  health,
  dashboard,
  createDemoRepository,
  createRepository,
  createArchiveRepository,
  getRepositories,
  repositoryDetail,
  removeRepository,
  analyzeRepository,
  startRepositoryAnalysis,
  analysisStatus,
  repositoryAnalyses,
  analysisDetail,
  analysisFiles,
  analysisFile,
  analysisDependencies,
  analysisCycles,
  analysisImpact,
  createIssue,
  listIssues,
  issueDetail,
  updateIssue,
  deleteIssue,
} from "../controllers/api.js";
export const api = Router();
api.get("/health", health);
api.use(secureRequests, json({ limit: "64kb" }));
api.use("/auth", auth);
api.use(
  protect,
  rateLimit({
    windowMs: 60000,
    limit: 150,
    keyGenerator: (_req, res) => res.locals.userId,
    message: { error: { message: "API request limit reached" } },
  }),
);
api.get("/dashboard", dashboard);
api.post("/repositories/demo", createDemoRepository);
api.post("/repositories", createRepository);
api.post(
  "/repositories/archive",
  raw({
    type: ["application/zip", "application/octet-stream"],
    limit: MAX_ARCHIVE_BYTES,
    inflate: false,
  }),
  createArchiveRepository,
);
api.get("/repositories", getRepositories);
api.get("/repositories/:id", repositoryDetail);
api.delete("/repositories/:id", removeRepository);
api.post("/repositories/:id/analyze", analyzeRepository);
api.post("/repositories/:id/analyses/start", startRepositoryAnalysis);
api.get("/repositories/:id/analyses", repositoryAnalyses);
api.get("/analyses/:id", analysisDetail);
api.get("/analyses/:id/status", analysisStatus);
api.get("/analyses/:id/files", analysisFiles);
api.get("/analyses/:id/file", analysisFile);
api.get("/analyses/:id/dependencies", analysisDependencies);
api.get("/analyses/:id/cycles", analysisCycles);
api.get("/analyses/:id/impact", analysisImpact);
api.post("/issues", createIssue);
api.get("/issues", listIssues);
api.get("/issues/:id", issueDetail);
api.patch("/issues/:id", updateIssue);
api.delete("/issues/:id", deleteIssue);
