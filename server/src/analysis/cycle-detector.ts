import type { Cycle, Edge } from "./types.js";
import { HttpError } from "../utils/errors.js";

// Enumeration can be exponential even inside a small strongly connected component.
const MAX_CYCLES = 1_000;
const MAX_SEARCH_STEPS = 1_000_000;
const MAX_CYCLE_BYTES = 4_000_000;

/** Find directed cycles, returning closed paths and lengths without rotational duplicates. Include self-loops. */
export function detectCycles(
  paths: readonly string[],
  edges: readonly Edge[],
): Cycle[] {
  const vertices = [...new Set(paths)].sort();
  const outgoing = new Map(vertices.map((path) => [path, new Set<string>()]));
  const incoming = new Map(vertices.map((path) => [path, new Set<string>()]));
  for (const { source, target } of edges) {
    const targets = outgoing.get(source);
    const sources = incoming.get(target);
    if (targets && sources) {
      targets.add(target);
      sources.add(source);
    }
  }

  // First pass: record DFS finish order. The reverse pass uses that order
  // to collect one strongly connected component at a time.
  const visited = new Set<string>();
  const finished: string[] = [];
  function visit(path: string) {
    if (visited.has(path)) return;
    visited.add(path);
    for (const target of outgoing.get(path)!) visit(target);
    finished.push(path);
  }
  for (const path of vertices) visit(path);

  visited.clear();
  function collect(path: string, component: Set<string>) {
    if (visited.has(path)) return;
    visited.add(path);
    component.add(path);
    for (const source of incoming.get(path)!) collect(source, component);
  }

  const cycles: Cycle[] = [];
  let searchSteps = 0;
  let cycleBytes = 0;
  const exceeded = () =>
    new HttpError(
      422,
      "Circular dependency enumeration exceeds analysis limits",
    );
  for (const path of finished.reverse()) {
    if (visited.has(path)) continue;
    const component = new Set<string>();
    collect(path, component);
    if (component.size === 1 && !outgoing.get(path)!.has(path)) continue;
    for (const start of [...component].sort()) {
      const trail = [start];
      const onTrail = new Set(trail);
      // Only the lowest-ranked vertex in a cycle may emit it. Membership
      // is local to the current trail so overlapping cycles remain visible.
      function search(current: string) {
        for (const target of outgoing.get(current)!) {
          if (++searchSteps > MAX_SEARCH_STEPS) throw exceeded();
          if (!component.has(target) || target < start) continue;
          if (target === start) {
            const cycle = { path: [...trail, start], length: trail.length };
            cycleBytes += Buffer.byteLength(JSON.stringify(cycle));
            if (cycles.length >= MAX_CYCLES || cycleBytes > MAX_CYCLE_BYTES)
              throw exceeded();
            cycles.push(cycle);
          } else if (!onTrail.has(target)) {
            trail.push(target);
            onTrail.add(target);
            search(target);
            onTrail.delete(target);
            trail.pop();
          }
        }
      }
      search(start);
    }
  }
  return cycles;
}
