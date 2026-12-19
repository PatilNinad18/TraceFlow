import { Router } from "express";
import {
  health,
  dashboard,
  createDemoRepository,
  createRepository,
  getRepositories,
  repositoryDetail,
  removeRepository,
  analyzeRepository,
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
api.get("/dashboard", dashboard);
api.post("/repositories/demo", createDemoRepository);
api.post("/repositories", createRepository);
api.get("/repositories", getRepositories);
api.get("/repositories/:id", repositoryDetail);
api.delete("/repositories/:id", removeRepository);
api.post("/repositories/:id/analyze", analyzeRepository);
api.get("/repositories/:id/analyses", repositoryAnalyses);
api.get("/analyses/:id", analysisDetail);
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
