import { parseSource } from "./dependency-parser.js";
import { createDependencyResolver } from "./language-resolver.js";
import { detectCycles } from "./cycle-detector.js";
import type {
  SourceFile,
  Edge,
  ImportReference,
  ParsedSource,
  AnalysisStage,
} from "./types.js";
import { HttpError } from "../utils/errors.js";

const MAX_GRAPH_EDGES = 10_000;
function extractImports(files: SourceFile[]) {
  const imports: Record<string, ImportReference[]> = {};
  const parsed = new Map<string, ParsedSource>();
  for (const file of files) {
    try {
      const result = parseSource(file);
      parsed.set(file.path, result);
      imports[file.path] = result.imports;
    } catch (error) {
      if (error instanceof SyntaxError)
        throw new HttpError(422, `Unable to parse source file: ${file.path}`);
      throw error;
    }
  }
  return { imports, parsed };
}

function buildEdges(
  files: SourceFile[],
  imports: Record<string, ImportReference[]>,
  configs: SourceFile[],
  parsed: Map<string, ParsedSource>,
) {
  const resolveImport = createDependencyResolver(files, configs, parsed);
  const edges: Edge[] = [];
  for (const file of files) {
    const resolved = new Set<string>();
    for (const ref of imports[file.path]) {
      for (const target of resolveImport(file.path, ref)) {
        if (resolved.has(target)) continue;
        if (edges.length >= MAX_GRAPH_EDGES)
          throw new HttpError(422, "Dependency graph exceeds edge limit");
        resolved.add(target);
        edges.push({ source: file.path, target });
      }
    }
  }
  return edges;
}

type GraphResult = {
  edges: Edge[];
  cycles: ReturnType<typeof detectCycles>;
  imports: Record<string, ImportReference[]>;
};

export function analyze(
  files: SourceFile[],
  onStage?: undefined,
  configs?: SourceFile[],
): GraphResult;
export function analyze(
  files: SourceFile[],
  onStage: (stage: AnalysisStage) => Promise<void>,
  configs?: SourceFile[],
): Promise<GraphResult>;
export function analyze(
  files: SourceFile[],
  onStage?: (stage: AnalysisStage) => Promise<void>,
  configs: SourceFile[] = [],
): GraphResult | Promise<GraphResult> {
  if (onStage) return analyzeWithProgress(files, onStage, configs);
  const { imports, parsed } = extractImports(files);
  const edges = buildEdges(files, imports, configs, parsed);
  const cycles = detectCycles(
    files.map((file) => file.path),
    edges,
  );
  return { edges, cycles, imports };
}

async function analyzeWithProgress(
  files: SourceFile[],
  onStage: (stage: AnalysisStage) => Promise<void>,
  configs: SourceFile[],
): Promise<GraphResult> {
  await onStage("extracting");
  const { imports, parsed } = extractImports(files);
  await onStage("building");
  const edges = buildEdges(files, imports, configs, parsed);
  await onStage("cycles");
  const cycles = detectCycles(
    files.map((file) => file.path),
    edges,
  );
  return { edges, cycles, imports };
}
