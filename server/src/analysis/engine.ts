import { parseDependencies } from "./dependency-parser.js";
import { resolveImport } from "./import-resolver.js";
import { detectCycles } from "./cycle-detector.js";
import type { SourceFile, Edge, ImportReference } from "./types.js";
import { HttpError } from "../utils/errors.js";

const MAX_GRAPH_EDGES = 10_000;
export function analyze(files: SourceFile[]) {
  const paths = new Set(files.map((f) => f.path));
  const edges: Edge[] = [];
  const imports: Record<string, ImportReference[]> = {};
  for (const file of files) {
    try {
      imports[file.path] = parseDependencies(file);
    } catch (error) {
      if (error instanceof SyntaxError)
        throw new HttpError(422, `Unable to parse source file: ${file.path}`);
      throw error;
    }
    const resolved = new Set<string>();
    for (const ref of imports[file.path]) {
      const target = resolveImport(file.path, ref.specifier, paths);
      if (!target || resolved.has(target)) continue;
      if (edges.length >= MAX_GRAPH_EDGES)
        throw new HttpError(422, "Dependency graph exceeds edge limit");
      resolved.add(target);
      edges.push({ source: file.path, target });
    }
  }
  const cycles = detectCycles([...paths], edges);
  return { edges, cycles, imports };
}
