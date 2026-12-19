import type { SourceFile, Edge, Cycle, Impact } from "../analysis/types.js";
export const demoFiles: SourceFile[] = [
  {
    path: "src/app.js",
    content:
      "import { router } from './router.js';\nexport const app = router;",
    size: 0,
  },
  {
    path: "src/router.js",
    content: "import { auth } from './auth.js';\nexport const router = auth;",
    size: 0,
  },
  {
    path: "src/auth.js",
    content:
      "import { config } from './config.js';\nexport const auth = config;",
    size: 0,
  },
  {
    path: "src/config.js",
    content: "export const config = { port: 4000 };",
    size: 0,
  },
  {
    path: "src/utils/log.js",
    content:
      "import { format } from './format.js';\nexport const log = format;",
    size: 0,
  },
  {
    path: "src/utils/format.js",
    content: "import { log } from './log.js';\nexport const format = log;",
    size: 0,
  },
  {
    path: "src/health.js",
    content: "export const health = () => 'ok';",
    size: 0,
  },
].map((f) => ({ ...f, size: Buffer.byteLength(f.content) }));
export const demoEdges: Edge[] = [
  { source: "src/app.js", target: "src/router.js" },
  { source: "src/router.js", target: "src/auth.js" },
  { source: "src/auth.js", target: "src/config.js" },
  { source: "src/utils/log.js", target: "src/utils/format.js" },
  { source: "src/utils/format.js", target: "src/utils/log.js" },
];
export const demoCycles: Cycle[] = [
  {
    path: ["src/utils/log.js", "src/utils/format.js", "src/utils/log.js"],
    length: 2,
  },
];
const fixtures: Record<string, Impact> = {
  "src/config.js": {
    file: "src/config.js",
    direct: ["src/auth.js"],
    transitive: ["src/router.js", "src/app.js"],
    depths: { "src/auth.js": 1, "src/router.js": 2, "src/app.js": 3 },
    maxDepth: 3,
  },
  "src/auth.js": {
    file: "src/auth.js",
    direct: ["src/router.js"],
    transitive: ["src/app.js"],
    depths: { "src/router.js": 1, "src/app.js": 2 },
    maxDepth: 2,
  },
  "src/router.js": {
    file: "src/router.js",
    direct: ["src/app.js"],
    transitive: [],
    depths: { "src/app.js": 1 },
    maxDepth: 1,
  },
  "src/utils/log.js": {
    file: "src/utils/log.js",
    direct: ["src/utils/format.js"],
    transitive: [],
    depths: { "src/utils/format.js": 1 },
    maxDepth: 1,
  },
  "src/utils/format.js": {
    file: "src/utils/format.js",
    direct: ["src/utils/log.js"],
    transitive: [],
    depths: { "src/utils/log.js": 1 },
    maxDepth: 1,
  },
};
export function demoImpact(file: string): Impact {
  return (
    fixtures[file] || {
      file,
      direct: [],
      transitive: [],
      depths: {},
      maxDepth: 0,
    }
  );
}
