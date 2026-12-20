import type { Edge, Impact, SourceFile } from "../../types";
import { folderOf } from "./architecture";

export type SizeMetric = "incoming" | "outgoing" | "total" | "uniform";
export type ForceMode = "dependency" | "impact" | "cycle";

export interface ForceNode {
  id: string;
  module: string;
  color: string;
  incoming: number;
  outgoing: number;
  x?: number;
  y?: number;
}

export interface ForceLink {
  from: string;
  to: string;
  key: string;
  reciprocal: boolean;
  source: string | ForceNode;
  target: string | ForceNode;
}

const palette = [
  "#3e8ac8",
  "#60b65b",
  "#9b80ca",
  "#f78c2f",
  "#54bcca",
  "#da453b",
  "#ef8b92",
  "#f6ce65",
  "#8badde",
  "#a8d88d",
  "#b9a4d7",
  "#ffc17b",
  "#42ad98",
  "#d87caf",
  "#abc8eb",
  "#e8a33f",
];

export function moduleColor(module: string) {
  let hash = 2166136261;
  for (let i = 0; i < module.length; i++) {
    hash = Math.imul(hash ^ module.charCodeAt(i), 16777619);
  }
  return palette[(hash >>> 0) % palette.length];
}

export const edgeKey = (from: string, to: string) => JSON.stringify([from, to]);

export function forceSnapshot(files: SourceFile[], edges: Edge[]) {
  const nodes = new Map<string, ForceNode>();
  const neighbors = new Map<string, Set<string>>();
  const colors = new Map<string, string>();
  const unusedColors = new Set(palette);
  for (const module of [
    ...new Set(files.map(({ path }) => folderOf(path))),
  ].sort()) {
    const preferred = moduleColor(module);
    const color =
      unusedColors.has(preferred) || !unusedColors.size
        ? preferred
        : unusedColors.values().next().value!;
    colors.set(module, color);
    unusedColors.delete(color);
  }
  for (const { path } of files) {
    const module = folderOf(path);
    nodes.set(path, {
      id: path,
      module,
      color: colors.get(module)!,
      incoming: 0,
      outgoing: 0,
    });
    neighbors.set(path, new Set());
  }
  const links = new Map<string, ForceLink>();
  for (const { source, target } of edges) {
    const fromNode = nodes.get(source),
      toNode = nodes.get(target);
    const key = edgeKey(source, target);
    if (!fromNode || !toNode || links.has(key)) continue;
    fromNode.outgoing++;
    toNode.incoming++;
    neighbors.get(source)!.add(target);
    neighbors.get(target)!.add(source);
    links.set(key, {
      key,
      from: source,
      to: target,
      source,
      target,
      reciprocal: false,
    });
  }
  for (const link of links.values()) {
    link.reciprocal =
      link.from !== link.to && links.has(edgeKey(link.to, link.from));
  }
  return { nodes, links: [...links.values()], neighbors };
}

export function visibleGraph(
  snapshot: ReturnType<typeof forceSnapshot>,
  files: SourceFile[],
) {
  const visible = new Set(files.map(({ path }) => path));
  return {
    nodes: [...visible].flatMap((path) => {
      const node = snapshot.nodes.get(path);
      return node ? [{ ...node }] : [];
    }),
    links: snapshot.links
      .filter(({ from, to }) => visible.has(from) && visible.has(to))
      .map((link) => ({ ...link })),
  };
}

export function importance(node: ForceNode, metric: SizeMetric) {
  if (metric === "uniform") return 0;
  return metric === "total" ? node.incoming + node.outgoing : node[metric];
}

export function nodeRadius(node: ForceNode, metric: SizeMetric) {
  return metric === "uniform"
    ? 8
    : Math.min(24, 4 + 3 * Math.sqrt(importance(node, metric)));
}

export function graphHighlights(
  mode: ForceMode,
  selected: string,
  impact?: Impact,
  cyclePath?: string[],
) {
  const direct = new Set(mode === "impact" ? impact?.direct : []);
  const transitive = new Set(mode === "impact" ? impact?.transitive : []);
  const cycle = new Set(mode === "cycle" ? cyclePath : []);
  const cycleEdges = new Set<string>();
  if (mode === "cycle" && cyclePath?.length) {
    for (let i = 1; i < cyclePath.length; i++)
      cycleEdges.add(edgeKey(cyclePath[i - 1], cyclePath[i]));
    if (cyclePath[0] !== cyclePath.at(-1) || cyclePath.length === 1) {
      cycleEdges.add(edgeKey(cyclePath.at(-1)!, cyclePath[0]));
    }
  }
  const nodeRole = (id: string) => {
    if (id === selected) return "selected";
    if (cycle.has(id)) return "cycle";
    if (direct.has(id)) return "direct";
    if (transitive.has(id)) return "transitive";
    return "normal";
  };
  const nodeRelevant = (id: string) =>
    mode === "cycle" && cycle.size
      ? cycle.has(id)
      : mode === "impact" && impact
        ? nodeRole(id) !== "normal"
        : true;
  const edgeHighlighted = ({
    from,
    to,
    key,
  }: Pick<ForceLink, "from" | "to" | "key">) =>
    mode === "cycle"
      ? cycleEdges.has(key)
      : mode === "impact" && !!impact && nodeRelevant(from) && nodeRelevant(to);
  return {
    nodeRole,
    nodeRelevant,
    edgeHighlighted,
    dim:
      (mode === "cycle" && cycle.size > 0) || (mode === "impact" && !!impact),
  };
}
