export interface User {
  _id: string;
  name: string;
  email: string;
}
export interface Repository {
  _id: string;
  name: string;
  owner: string;
  url: string;
  description: string;
  branch: string;
  demo: boolean;
  source?: "github" | "archive";
  latest?: Analysis;
}
export interface Analysis {
  _id: string;
  repositoryId: string;
  sha: string;
  status: string;
  message?: string;
  stage?:
    | "fetching"
    | "scanning"
    | "extracting"
    | "building"
    | "cycles"
    | "preparing"
    | "complete";
  scannedFiles?: number;
  totalFiles?: number;
  fileCount: number;
  edgeCount: number;
  cycleCount: number;
  createdAt: string;
}
export interface SourceFile {
  path: string;
  size: number;
  content?: string;
  imports?: { specifier: string; kind: string }[];
  dependencies?: string[];
  dependents?: string[];
}
export interface Edge {
  source: string;
  target: string;
}
export interface Cycle {
  path: string[];
  length: number;
}
export interface Impact {
  file: string;
  direct: string[];
  transitive: string[];
  depths: Record<string, number>;
  maxDepth: number;
}
export interface Issue {
  _id: string;
  repositoryId: string;
  title: string;
  description: string;
  priority: string;
  category?: string;
  status: string;
  files: string[];
  createdAt: string;
  updatedAt: string;
}
export interface Dashboard {
  repositories: number;
  files: number;
  dependencies: number;
  cycles: number;
  openIssues: number;
  recent: Analysis[];
  repos: Repository[];
}
