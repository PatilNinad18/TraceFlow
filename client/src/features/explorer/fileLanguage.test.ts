import { expect, test } from "vitest";
import { fileLanguage } from "./fileLanguage";

test.each([
  ["src/App.tsx", "typescript", "TS"],
  ["src/main.cjs", "javascript", "JS"],
  ["backend/main.py", "python", "PY"],
  ["src/Main.java", "java", "JAVA"],
  ["service/main.go", "go", "GO"],
  ["src/lib.rs", "rust", "RS"],
  ["native/main.c", "c", "C"],
  ["include/value.hpp", "cpp", "H++"],
  ["unknown.txt", "plaintext", "FILE"],
])(
  "selects syntax highlighting and tree label for %s",
  (path, editor, label) => {
    expect(fileLanguage(path)).toEqual({ editor, label });
  },
);
