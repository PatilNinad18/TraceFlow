import { expect, test } from "vitest";
import { architectureData, fileId, moduleId } from "./architecture";

const files = [
  "src/a.ts",
  "src/b.ts",
  "src/deep/c.ts",
  "shared/d.ts",
  "index.ts",
].map((path) => ({ path, size: 1 }));
const edges = [
  { source: "src/a.ts", target: "src/b.ts" },
  { source: "src/a.ts", target: "shared/d.ts" },
  { source: "src/b.ts", target: "shared/d.ts" },
  { source: "shared/d.ts", target: "src/deep/c.ts" },
  { source: "index.ts", target: "src/a.ts" },
];

test("groups actual folders and preserves directed relationship counts", () => {
  const result = architectureData(files, edges, new Set());
  expect(
    result.groups.map((group) => [
      group.path,
      group.files.length,
      group.internal,
    ]),
  ).toEqual([
    [".", 1, 0],
    ["shared", 1, 0],
    ["src", 2, 1],
    ["src/deep", 1, 0],
  ]);
  expect(result.relationships).toContainEqual({
    source: moduleId("src"),
    target: moduleId("shared"),
    count: 2,
    fileLevel: false,
  });
  expect(result.related.get("src")).toEqual(new Set(["shared", "."]));
});
test("expands modules into exact file edges and aggregates only collapsed endpoints", () => {
  const result = architectureData(files, edges, new Set(["src", "shared"]));
  expect(result.relationships).toContainEqual({
    source: fileId("src/a.ts"),
    target: fileId("src/b.ts"),
    count: 1,
    fileLevel: true,
  });
  expect(result.relationships).toContainEqual({
    source: fileId("src/b.ts"),
    target: fileId("shared/d.ts"),
    count: 1,
    fileLevel: true,
  });
  expect(result.relationships).toContainEqual({
    source: fileId("shared/d.ts"),
    target: moduleId("src/deep"),
    count: 1,
    fileLevel: false,
  });
  expect(result.relationships.reduce((n, edge) => n + edge.count, 0)).toBe(
    edges.length,
  );
});
test("uses the filtered file set for both endpoints", () => {
  const result = architectureData(files.slice(0, 2), edges, new Set());
  expect(result.groups).toHaveLength(1);
  expect(result.groups[0].internal).toBe(1);
  expect(result.relationships).toEqual([]);
});
