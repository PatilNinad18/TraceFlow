import type { Edge, Impact } from "./types.js";

/** Reverse BFS from file, excluding the starting file, tracking shortest distances and unique direct/transitive dependents. */
export function analyzeImpact(file: string, edges: readonly Edge[]): Impact {
  const dependents = new Map<string, string[]>();
  for (const { source, target } of edges) {
    const incoming = dependents.get(target);
    if (incoming) incoming.push(source);
    else dependents.set(target, [source]);
  }

  const queue = [{ path: file, depth: 0 }];
  const depths = new Map([[file, 0]]);
  const direct: string[] = [];
  const transitive: string[] = [];
  let maxDepth = 0;

  for (let head = 0; head < queue.length; head++) {
    const { path, depth } = queue[head];
    const nextDepth = depth + 1;
    for (const dependent of dependents.get(path) ?? []) {
      if (depths.has(dependent)) continue;
      depths.set(dependent, nextDepth);
      queue.push({ path: dependent, depth: nextDepth });
      if (nextDepth === 1) direct.push(dependent);
      else transitive.push(dependent);
      maxDepth = nextDepth;
    }
  }

  depths.delete(file);
  return { file, direct, transitive, depths: Object.fromEntries(depths), maxDepth };
}
