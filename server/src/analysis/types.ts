export interface SourceFile {
  path: string;
  size: number;
  content: string;
}
export interface ImportReference {
  specifier: string;
  kind: "import" | "export";
  mode?: "python-from" | "rust-mod" | "rust-path";
  context?: string;
}

export interface ParsedSource {
  imports: ImportReference[];
  javaPackage?: string;
  javaTypes?: string[];
}
export interface Edge {
  source: string;
  target: string;
}
export interface Impact {
  file: string;
  direct: string[];
  transitive: string[];
  depths: Record<string, number>;
  maxDepth: number;
}
export interface Cycle {
  path: string[];
  length: number;
}

export const analysisStages = [
  "fetching",
  "scanning",
  "extracting",
  "building",
  "cycles",
  "preparing",
  "complete",
] as const;
export type AnalysisStage = (typeof analysisStages)[number];
