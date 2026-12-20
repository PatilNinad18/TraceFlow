import { describe, test, expect } from "vitest";
import { parseDependencies } from "../analysis/dependency-parser.js";
import { resolveImport } from "../analysis/import-resolver.js";
import { analyzeImpact } from "../analysis/impact-analyzer.js";
import { detectCycles } from "../analysis/cycle-detector.js";
import { analyze } from "../analysis/engine.js";
import { demoImpact, demoCycles, demoEdges } from "../services/demo.js";
import {
  importFixture,
  repositoryPaths,
  complexEdges,
  complexPaths,
} from "./fixtures.js";
describe("dependency parser", () => {
  test("extracts static imports and re-exports in source order", () => {
    expect(parseDependencies(importFixture)).toEqual([
      { specifier: "./a", kind: "import" },
      { specifier: "./a", kind: "import" },
      { specifier: "./nested", kind: "export" },
      { specifier: "./missing", kind: "export" },
      { specifier: "react", kind: "import" },
      { specifier: "./dynamic.js", kind: "import" },
    ]);
  });

  test("includes namespace re-exports and literal require calls, but skips local exports", () => {
    const content = [
      'export * as helpers from "./helpers";',
      'const local = require("./commonjs");',
      "export { local };",
      "export default local;",
    ].join("\n");
    expect(
      parseDependencies({ path: "src/main.js", content, size: content.length }),
    ).toEqual([
      { specifier: "./helpers", kind: "export" },
      { specifier: "./commonjs", kind: "import" },
    ]);
  });

  test("supports TSX and includes type-only module references", () => {
    const content = [
      'import type { Props } from "./props";',
      'export type { State } from "./state";',
      "export const View = (props: Props) => <div>{props.label}</div>;",
    ].join("\n");
    expect(
      parseDependencies({
        path: "src/View.tsx",
        content,
        size: content.length,
      }),
    ).toEqual([
      { specifier: "./props", kind: "import" },
      { specifier: "./state", kind: "export" },
    ]);
  });

  test("allows angle-bracket type assertions in plain TypeScript", () => {
    const content =
      'import { value } from "./input"; export const n = <number>value;';
    expect(
      parseDependencies({ path: "src/main.ts", content, size: content.length }),
    ).toEqual([{ specifier: "./input", kind: "import" }]);
  });

  test("throws on malformed source", () => {
    const content = 'import { item from "./item";';
    expect(() =>
      parseDependencies({ path: "src/bad.js", content, size: content.length }),
    ).toThrow(SyntaxError);
  });

  test("extracts nested literal dynamic imports and skips computed or shadowed require calls", () => {
    const content = `async function load() { await import('./lazy'); require('./runtime'); }
      function custom(require) { require('./shadowed'); }
      import(name); require(name);`;
    expect(
      parseDependencies({ path: "src/main.js", content, size: content.length }),
    ).toEqual([
      { specifier: "./lazy", kind: "import" },
      { specifier: "./runtime", kind: "import" },
    ]);
  });
});

describe("import resolver", () => {
  test.each([
    ["src/main.js", "./a.js", "src/a.js"],
    ["src/main.js", "./a", "src/a.js"],
    ["src/main.js", "./nested", "src/nested/index.js"],
    ["src/main.js", "./nested/", "src/nested/index.js"],
    ["src/main.js", "./nested/../a", "src/a.js"],
    ["src/nested/index.js", "../a", "src/a.js"],
    ["src/nested/index.js", ".", "src/nested/index.js"],
    ["main.js", "./src/a", "src/a.js"],
  ])("resolves %s importing %s to %s", (importer, specifier, expected) => {
    expect(resolveImport(importer, specifier, repositoryPaths)).toBe(expected);
  });

  test("probes exact files, then extensions in order, then index files", () => {
    const paths = new Set([
      "src/tool/index.js",
      "src/tool.ts",
      "src/tool.js",
      "src/tool",
      "src/nested/index.ts",
      "src.js",
      "src/index.js",
      "index.js",
    ]);
    expect(resolveImport("src/main.js", "./tool", paths)).toBe("src/tool");
    expect(resolveImport("src/main.js", "./tool/", paths)).toBe(
      "src/tool/index.js",
    );
    paths.delete("src/tool");
    expect(resolveImport("src/main.js", "./tool", paths)).toBe("src/tool.js");
    paths.delete("src/tool.js");
    expect(resolveImport("src/main.js", "./tool", paths)).toBe("src/tool.ts");
    paths.delete("src/tool.ts");
    expect(resolveImport("src/main.js", "./tool", paths)).toBe(
      "src/tool/index.js",
    );
    expect(resolveImport("src/main.js", "./nested", paths)).toBe(
      "src/nested/index.ts",
    );
    expect(resolveImport("src/nested/index.ts", "..", paths)).toBe(
      "src/index.js",
    );
    expect(resolveImport("src/main.js", "..", paths)).toBe("index.js");
  });

  test("resolves TypeScript ESM output extensions and dotted module names", () => {
    const paths = new Set([
      "src/engine.ts",
      "src/main.mts",
      "src/helper.cts",
      "src/file.test.ts",
    ]);
    expect(resolveImport("src/main.ts", "./engine.js", paths)).toBe(
      "src/engine.ts",
    );
    expect(resolveImport("src/main.ts", "./main.mjs", paths)).toBe(
      "src/main.mts",
    );
    expect(resolveImport("src/main.ts", "./helper.cjs", paths)).toBe(
      "src/helper.cts",
    );
    expect(resolveImport("src/main.ts", "./file.test", paths)).toBe(
      "src/file.test.ts",
    );
    expect(resolveImport("src/main.js", "./engine.js", paths)).toBeNull();
    paths.add("src/engine.js");
    expect(resolveImport("src/main.ts", "./engine.js", paths)).toBe(
      "src/engine.js",
    );
  });

  test.each(["./missing", "./A", "./a.ts", "react", "/src/a.js", "../../a"])(
    "returns null for an unresolved or external specifier %s",
    (specifier) => {
      const paths = new Set([
        ...repositoryPaths,
        "react",
        "/src/a.js",
        "../a.js",
      ]);
      expect(resolveImport("src/main.js", specifier, paths)).toBeNull();
    },
  );
});

describe("impact analyzer", () => {
  test("finds dependents along the demo chain", () => {
    expect(analyzeImpact("src/config.js", demoEdges)).toEqual({
      file: "src/config.js",
      direct: ["src/auth.js"],
      transitive: ["src/router.js", "src/app.js"],
      depths: { "src/auth.js": 1, "src/router.js": 2, "src/app.js": 3 },
      maxDepth: 3,
    });
  });

  test("keeps shortest paths and reports each dependent once", () => {
    const edges = [
      { source: "left", target: "root" },
      { source: "left", target: "root" },
      { source: "right", target: "root" },
      { source: "shared", target: "left" },
      { source: "shared", target: "right" },
      { source: "shortcut", target: "shared" },
      { source: "shortcut", target: "root" },
      { source: "root", target: "outgoing" },
    ];
    expect(analyzeImpact("root", edges)).toEqual({
      file: "root",
      direct: ["left", "right", "shortcut"],
      transitive: ["shared"],
      depths: { left: 1, right: 1, shortcut: 1, shared: 2 },
      maxDepth: 2,
    });
  });

  test("excludes the starting file when a cycle returns to it", () => {
    expect(analyzeImpact("b", complexEdges)).toEqual({
      file: "b",
      direct: ["main", "a", "c"],
      transitive: [],
      depths: { main: 1, a: 1, c: 1 },
      maxDepth: 1,
    });
  });

  test.each(["disconnected", "self"])(
    "returns no dependents for %s",
    (file) => {
      expect(analyzeImpact(file, complexEdges)).toEqual({
        file,
        direct: [],
        transitive: [],
        depths: {},
        maxDepth: 0,
      });
    },
  );
});

describe("cycle detector", () => {
  test("rejects dense graphs before exhausting resources", () => {
    const paths = Array.from({ length: 10 }, (_, i) => `file-${i}`);
    const edges = paths.flatMap((source) =>
      paths
        .filter((target) => target !== source)
        .map((target) => ({ source, target })),
    );
    expect(() => detectCycles(paths, edges)).toThrow(
      "Circular dependency enumeration exceeds analysis limits",
    );
  });
  test("reports each closed cycle and self-loop once despite duplicate edges", () => {
    expect(
      detectCycles(complexPaths, [
        ...complexEdges,
        { source: "c", target: "b" },
      ]),
    ).toEqual([
      { path: ["self", "self"], length: 1 },
      { path: ["b", "c", "b"], length: 2 },
    ]);
  });

  test("finds overlapping cycles and distinguishes opposite directions", () => {
    const paths = ["c", "b", "a"];
    const edges = paths.flatMap((source) =>
      paths
        .filter((target) => target !== source)
        .map((target) => ({ source, target })),
    );
    const cycles = detectCycles(paths, edges);
    expect(cycles).toHaveLength(5);
    expect(cycles).toEqual(
      expect.arrayContaining([
        { path: ["a", "b", "a"], length: 2 },
        { path: ["a", "c", "a"], length: 2 },
        { path: ["b", "c", "b"], length: 2 },
        { path: ["a", "b", "c", "a"], length: 3 },
        { path: ["a", "c", "b", "a"], length: 3 },
      ]),
    );
  });

  test("reports no cycles in a branching DAG with a disconnected file", () => {
    expect(
      detectCycles(
        ["a", "b", "c", "d", "isolated"],
        [
          { source: "a", target: "b" },
          { source: "a", target: "c" },
          { source: "b", target: "d" },
          { source: "c", target: "d" },
        ],
      ),
    ).toEqual([]);
  });
});

test("analyzes source into resolved edges and a closed cycle", () => {
  const files = [
    { path: "src/a.js", content: 'import "./nested"; import "external";' },
    { path: "src/nested/index.js", content: 'export * from "../a.js";' },
  ].map((file) => ({ ...file, size: Buffer.byteLength(file.content) }));
  expect(analyze(files)).toEqual({
    imports: {
      "src/a.js": [
        { specifier: "./nested", kind: "import" },
        { specifier: "external", kind: "import" },
      ],
      "src/nested/index.js": [{ specifier: "../a.js", kind: "export" }],
    },
    edges: [
      { source: "src/a.js", target: "src/nested/index.js" },
      { source: "src/nested/index.js", target: "src/a.js" },
    ],
    cycles: [
      { path: ["src/a.js", "src/nested/index.js", "src/a.js"], length: 2 },
    ],
  });
});

test("resolves declared aliases, root imports and inherited config against only repository files", () => {
  const makeFile = (path: string, content: string) => ({
    path,
    content,
    size: Buffer.byteLength(content),
  });
  const files = [
    makeFile(
      "project/src/app/page.tsx",
      `import View from '@/components/View'; import { data } from 'lib/data'; import 'react'; import '@/missing'; const lazy = import('@/components/View');`,
    ),
    makeFile(
      "project/src/components/View.tsx",
      `export default function View() { return null; }`,
    ),
    makeFile("project/src/lib/data.ts", `export const data = 1;`),
    makeFile("project/scripts/main.cjs", `require('../src/lib/data.ts');`),
  ];
  const configs = [
    makeFile(
      "project/tsconfig.json",
      `{"extends":"./tsconfig.base.json", "compilerOptions":{"moduleResolution":"bundler"}}`,
    ),
    makeFile(
      "project/tsconfig.base.json",
      `{// comment\n"compilerOptions":{"baseUrl":"./src","paths":{"@/*":["*"]},},}`,
    ),
  ];
  expect(analyze(files, undefined, configs).edges).toEqual([
    {
      source: "project/src/app/page.tsx",
      target: "project/src/components/View.tsx",
    },
    { source: "project/src/app/page.tsx", target: "project/src/lib/data.ts" },
    { source: "project/scripts/main.cjs", target: "project/src/lib/data.ts" },
  ]);
  expect(analyze(files).edges).toEqual([
    { source: "project/scripts/main.cjs", target: "project/src/lib/data.ts" },
  ]);
});

test("demo data is predetermined", () => {
  expect(demoImpact("src/config.js").maxDepth).toBe(3);
  expect(demoCycles[0].length).toBe(2);
});

test("reports analysis stages as each real engine operation starts", async () => {
  const stages: string[] = [];
  const files = [
    { path: "a.ts", content: 'import "./b.js";', size: 16 },
    { path: "b.ts", content: "export const value = 1;", size: 23 },
  ];
  const graph = await analyze(files, async (stage) => {
    stages.push(stage);
  });
  expect(stages).toEqual(["extracting", "building", "cycles"]);
  expect(graph).toEqual(analyze(files));
});

test("engine deduplicates edges and identifies malformed source", () => {
  const makeFile = (path: string, content: string) => ({
    path,
    content,
    size: Buffer.byteLength(content),
  });
  const result = analyze([
    makeFile("src/a.ts", 'import "./b.js"; export * from "./b";'),
    makeFile("src/b.ts", "export const b = 1;"),
  ]);
  expect(result.edges).toEqual([{ source: "src/a.ts", target: "src/b.ts" }]);
  expect(() => analyze([makeFile("broken.ts", "import { broken")])).toThrow(
    "Unable to parse source file: broken.ts",
  );
});
