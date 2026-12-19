export interface SourceFile {
  path: string;
  size: number;
  content: string;
}
export interface ImportReference {
  specifier: string;
  kind: "import" | "export";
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
