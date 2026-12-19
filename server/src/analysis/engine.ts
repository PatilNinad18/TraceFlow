import { parseDependencies } from "./dependency-parser.js";
import { resolveImport } from "./import-resolver.js";
import { detectCycles } from "./cycle-detector.js";
import type { SourceFile, Edge, ImportReference } from "./types.js";
export function analyze(files: SourceFile[]) {
  const paths = new Set(files.map((f) => f.path));
  const edges: Edge[] = [];
  const imports: Record<string, ImportReference[]> = {};
  for (const file of files) {
    imports[file.path] = parseDependencies(file);
    for (const ref of imports[file.path]) {
      const target = resolveImport(file.path, ref.specifier, paths);
      if (
        target &&
        !edges.some((e) => e.source === file.path && e.target === target)
      )
        edges.push({ source: file.path, target });
    }
  }
  const cycles = detectCycles([...paths], edges);
  return { edges, cycles, imports };
}
