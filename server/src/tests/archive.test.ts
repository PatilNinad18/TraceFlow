import { expect, test } from "vitest";
import { readRepositoryArchive } from "../services/archive.js";
import { storedZip } from "./zip-fixture.js";
import { env } from "../config/env.js";

test("reads supported source files and skips generated output", async () => {
  const files = await readRepositoryArchive(
    storedZip({
      "./src/main.ts": 'import "./helper.js";',
      "src/helper.ts": "export const x = 1",
      "dist/output.js": "skip",
      "node_modules/lib/index.js": "skip",
      "README.md": "skip",
      "tsconfig.json": '{"compilerOptions":{"paths":{"@/*":["src/*"]}}}',
      ".next/types/generated.ts": "skip",
      "backend/main.py": "import os",
      "backend/.venv/lib.py": "skip",
      "service/go.mod": "module example.com/service",
      "service/main.go": "package main",
      "native/main.c": '#include "helper.h"',
      "native/helper.h": "",
      "java/Main.java": "class Main {}",
      "rust/src/main.rs": "fn main() {}",
      "rust/target/build.rs": "skip",
    }),
  );
  expect(files.map((file) => file.path)).toEqual([
    "src/main.ts",
    "src/helper.ts",
    "tsconfig.json",
    "backend/main.py",
    "service/go.mod",
    "service/main.go",
    "native/main.c",
    "native/helper.h",
    "java/Main.java",
    "rust/src/main.rs",
  ]);
  expect(files[0].content).toBe('import "./helper.js";');
});
test.each([
  Buffer.alloc(0),
  Buffer.from("not a zip"),
  storedZip({ "README.md": "no source" }),
  storedZip({ "../escape.js": "bad" }),
])("rejects invalid, unsupported or unsafe archives", async (buffer) => {
  await expect(readRepositoryArchive(buffer)).rejects.toThrow();
});
test("rejects oversized source entries before reading them", async () => {
  await expect(
    readRepositoryArchive(
      storedZip({ "main.js": "x".repeat(env.MAX_FILE_BYTES + 1) }),
    ),
  ).rejects.toThrow("ZIP exceeds configured source limits");
});
