import type { Edge, SourceFile } from "../analysis/types.js";

/** Inputs prepared for the Code0 algorithm test cases. */
export const importFixture: SourceFile = {
  path: "src/main.js",
  content: [
    "import { a } from './a';",
    "import { a as duplicate } from './a';",
    "export { b } from './nested';",
    "export * from './missing';",
    "import 'react';",
    "const lazy = import('./dynamic.js');",
  ].join("\n"),
  get size() {
    return Buffer.byteLength(this.content);
  },
};

export const repositoryPaths = new Set([
  "src/main.js",
  "src/a.js",
  "src/nested/index.js",
  "src/disconnected.js",
]);

export const complexEdges: Edge[] = [
  { source: "main", target: "a" },
  { source: "main", target: "b" },
  { source: "a", target: "b" },
  { source: "b", target: "c" },
  { source: "c", target: "b" },
  { source: "self", target: "self" },
];

export const complexPaths = ["main", "a", "b", "c", "self", "disconnected"];
