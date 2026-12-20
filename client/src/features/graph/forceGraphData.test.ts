import { describe, expect, test } from "vitest";
import {
  edgeKey,
  forceSnapshot,
  graphHighlights,
  moduleColor,
  nodeRadius,
  visibleGraph,
} from "./forceGraphData";

const files = ["src/a.ts", "src/b.ts", "lib/c.ts", "isolated.ts"].map(
  (path) => ({ path, size: 40 }),
);
const [a, b, c, isolated] = files.map(({ path }) => path);
const edges = [
  { source: a, target: b },
  { source: a, target: b },
  { source: b, target: a },
  { source: c, target: a },
  { source: a, target: a },
  { source: "unknown.ts", target: a },
];

describe("force graph snapshot", () => {
  test("counts unique directed imports, including a self-loop, and retains full metrics when filtered", () => {
    const snapshot = forceSnapshot(files, edges);
    expect(snapshot.nodes.get(a)).toMatchObject({ incoming: 3, outgoing: 2 });
    expect(snapshot.nodes.get(b)).toMatchObject({ incoming: 1, outgoing: 1 });
    expect(snapshot.nodes.get(c)).toMatchObject({ incoming: 0, outgoing: 1 });
    expect(snapshot.nodes.get(isolated)).toMatchObject({
      incoming: 0,
      outgoing: 0,
    });
    expect(snapshot.links).toHaveLength(4);
    expect(snapshot.neighbors.get(a)).toEqual(new Set([b, c, a]));
    expect(
      snapshot.links.find(({ key }) => key === edgeKey(a, b))?.reciprocal,
    ).toBe(true);
    const visible = visibleGraph(snapshot, files.slice(0, 2));
    expect(visible.nodes[0].incoming).toBe(3);
    expect(visible.links.map(({ source, target }) => [source, target])).toEqual(
      [
        [a, b],
        [b, a],
        [a, a],
      ],
    );
    visible.nodes[0].x = 42;
    visible.links[0].source = visible.nodes[0];
    expect(snapshot.nodes.get(a)?.x).toBeUndefined();
    expect(snapshot.links[0].source).toBe(a);
    expect(visibleGraph(snapshot, [])).toEqual({ nodes: [], links: [] });
  });

  test("scales radius by the chosen metric and bounds large and zero-size nodes", () => {
    const snapshot = forceSnapshot(files, edges);
    const node = snapshot.nodes.get(a)!;
    expect(nodeRadius(node, "incoming")).toBeCloseTo(4 + 3 * Math.sqrt(3));
    expect(nodeRadius(node, "outgoing")).toBeCloseTo(4 + 3 * Math.sqrt(2));
    expect(nodeRadius(node, "total")).toBeCloseTo(4 + 3 * Math.sqrt(5));
    expect(nodeRadius(node, "uniform")).toBe(8);
    expect(nodeRadius(snapshot.nodes.get(isolated)!, "incoming")).toBe(4);
    expect(nodeRadius({ ...node, incoming: 1000 }, "incoming")).toBe(24);
  });

  test("assigns stable folder colors across orderings", () => {
    const first = forceSnapshot(files, edges);
    const second = forceSnapshot([...files].reverse(), edges);
    expect(first.nodes.get(a)?.color).toBe(first.nodes.get(b)?.color);
    expect(first.nodes.get(a)?.color).toBe(second.nodes.get(a)?.color);
    const folders = Array.from({ length: 16 }, (_, index) => ({
      path: `folder-${index}/file.ts`,
      size: 1,
    }));
    const colors = [...forceSnapshot(folders, []).nodes.values()].map(
      (node) => node.color,
    );
    expect(new Set(colors).size).toBe(16);
    expect(moduleColor("src")).toMatch(/^#[0-9a-f]{6}$/);
    expect(
      new Set(
        ["src", "lib", "test", "backend", "frontend", "assets"].map(
          moduleColor,
        ),
      ).size,
    ).toBeGreaterThan(3);
  });
});

test("emphasizes selected, direct and transitive nodes independently", () => {
  const impact = graphHighlights("impact", a, {
    file: a,
    direct: [b],
    transitive: [c],
    depths: {},
    maxDepth: 2,
  });
  expect([a, b, c, isolated].map(impact.nodeRole)).toEqual([
    "selected",
    "direct",
    "transitive",
    "normal",
  ]);
  expect(impact.nodeRelevant(isolated)).toBe(false);
  expect(impact.nodeRelevant(c)).toBe(true);
  expect(graphHighlights("dependency", a).nodeRole(a)).toBe("selected");
});

test("highlights exact directed cycle edges, not chords or unrelated edges", () => {
  const cycle = graphHighlights("cycle", c, undefined, [a, b, a]);
  const check = (from: string, to: string) =>
    cycle.edgeHighlighted({ from, to, key: edgeKey(from, to) });
  expect(check(a, b)).toBe(true);
  expect(check(b, a)).toBe(true);
  expect(check(a, a)).toBe(false);
  expect(check(c, a)).toBe(false);
  expect(cycle.nodeRole(a)).toBe("cycle");
  expect(cycle.nodeRelevant(c)).toBe(false);
  const self = graphHighlights("cycle", b, undefined, [a, a]);
  expect(self.edgeHighlighted({ from: a, to: a, key: edgeKey(a, a) })).toBe(
    true,
  );
  expect(graphHighlights("cycle", a).dim).toBe(false);
});
