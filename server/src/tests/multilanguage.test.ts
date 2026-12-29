import { expect, test } from "vitest";
import { analyze } from "../analysis/engine.js";
import { analyzeImpact } from "../analysis/impact-analyzer.js";
import { parseDependencies } from "../analysis/dependency-parser.js";
import { isSupportedEntry } from "../analysis/languages.js";

const file = (path: string, content = "") => ({
  path,
  content,
  size: Buffer.byteLength(content),
});
const edge = (source: string, target: string) => ({ source, target });

test("recognizes only the supported source and metadata entries", () => {
  for (const path of [
    "main.py",
    "types.pyi",
    "Main.java",
    "src/main/java/com/target/Foo.java",
    "main.go",
    "main.rs",
    "main.c",
    "header.hpp",
    "main.ts",
    "go.mod",
    "backend/pyproject.toml",
    "Cargo.toml",
  ])
    expect(isSupportedEntry(path)).toBe(true);
  for (const path of [
    "node_modules/x.ts",
    "venv/lib/main.py",
    "target/generated.rs",
    "README.md",
    "file.__proto__",
    "file.json",
    "foo.so",
  ])
    expect(isSupportedEntry(path)).toBe(false);
});

test("extracts Python imports, aliases, nested declarations and package-relative members", () => {
  expect(
    parseDependencies(
      file(
        "main.py",
        `# import fake\ntext = 'import fake'\nimport os, pkg.tools as tools\nfrom . import util as u, other\nfrom ..models import (User, Role as R)\nfrom pkg import *\ndef load():\n    import inner\n`,
      ),
    ),
  ).toEqual([
    { specifier: "os", kind: "import" },
    { specifier: "pkg.tools", kind: "import" },
    { specifier: ".util", kind: "import", mode: "python-from", context: "." },
    { specifier: ".other", kind: "import", mode: "python-from", context: "." },
    {
      specifier: "..models.User",
      kind: "import",
      mode: "python-from",
      context: "..models",
    },
    {
      specifier: "..models.Role",
      kind: "import",
      mode: "python-from",
      context: "..models",
    },
    { specifier: "pkg", kind: "import" },
    { specifier: "inner", kind: "import" },
  ]);
});

test("resolves Python src layouts, packages and relative cycles while retaining JS/TS edges", () => {
  const a = "backend/src/app/a.py",
    b = "backend/src/app/b.py",
    models = "backend/src/app/models.py",
    helper = "backend/src/app/nested/helper.py";
  const files = [
    file("backend/src/app/__init__.py"),
    file(
      a,
      `from . import b\nfrom app.models import User\nimport sys\nfrom ....outside import missing`,
    ),
    file(b, "from .a import run"),
    file(models, "class User: pass"),
    file(helper, "from ..models import User"),
    file("outside.py"),
    file("src/a.ts", 'import "./b.js"; import "../outside.py";'),
    file("src/b.ts", "export const value = 1;"),
  ];
  const result = analyze(files, undefined, [
    file("backend/pyproject.toml", "[project]\nname = 'app'"),
  ]);
  expect(result.edges).toEqual([
    edge(a, b),
    edge(a, models),
    edge(b, a),
    edge(helper, models),
    edge("src/a.ts", "src/b.ts"),
  ]);
  expect(result.cycles).toContainEqual({ path: [a, b, a], length: 2 });
  expect(analyzeImpact(models, result.edges)).toMatchObject({
    direct: [a, helper],
    transitive: [b],
    maxDepth: 2,
  });
});

test("resolves Java imports, nested types, static members and project-local wildcard imports", () => {
  const root = "src/main/java/com/example/";
  const main = root + "app/Main.java",
    model = root + "model/User.java",
    constants = root + "lib/Constants.java",
    helper = root + "lib/Helper.java";
  const result = analyze([
    file(
      main,
      "package com.example.app; import com.example.model.User.Inner; import static com.example.lib.Constants.VALUE; import com.example.lib.*; import java.util.List; /* import fake.X; */ public class Main {}",
    ),
    file(
      model,
      "package com.example.model; public class User { static class Inner {} }",
    ),
    file(
      constants,
      "package com.example.lib; public class Constants { static int VALUE = 1; }",
    ),
    file(helper, "package com.example.lib; public class Helper {}"),
  ]);
  expect(result.edges).toEqual([
    edge(main, model),
    edge(main, constants),
    edge(main, helper),
  ]);
});

test("maps Go module imports to captured package files and excludes external imports and test-only files", () => {
  const main = "service/main.go",
    first = "service/internal/util/a.go",
    second = "service/internal/util/b.go";
  const result = analyze(
    [
      file(
        main,
        'package main\nimport (\n u "example.com/service/internal/util"\n _ `fmt`\n "other.org/util"\n)\n',
      ),
      file(first, "package util"),
      file(second, "package util"),
      file("service/internal/util/a_test.go", "package util"),
    ],
    undefined,
    [file("service/go.mod", "module example.com/service\n\ngo 1.22")],
  );
  expect(result.edges).toEqual([edge(main, first), edge(main, second)]);
  expect(analyzeImpact(first, result.edges).direct).toEqual([main]);
});

test("resolves Rust local module declarations, grouped uses and custom paths", () => {
  const main = "src/lib.rs",
    foo = "src/foo.rs",
    nested = "src/foo/nested.rs",
    bar = "src/bar/mod.rs",
    custom = "src/custom/util.rs";
  const result = analyze([
    file(
      main,
      'mod foo; pub use crate::{foo::Thing, bar::Bar}; mod bar; #[path = "custom/util.rs"] mod custom; use serde::Thing;',
    ),
    file(foo, "pub mod nested; use crate::bar::Bar; pub struct Thing;"),
    file(nested, "use super::super::bar::Bar;"),
    file(bar, "pub struct Bar;"),
    file(custom, "pub fn run() {}"),
  ]);
  expect(result.edges).toEqual([
    edge(main, foo),
    edge(main, bar),
    edge(main, custom),
    edge(foo, nested),
    edge(foo, bar),
    edge(nested, bar),
  ]);
});

test("resolves literal C and C++ includes within the repository without treating macros or comments as imports", () => {
  const main = "native/src/main.cpp",
    local = "native/src/local.h",
    shared = "native/include/shared/value.hpp",
    c = "native/src/tool.c";
  const result = analyze([
    file(
      main,
      '#include "local.h"\n#include <shared/value.hpp>\n#include <vector>\n// #include "missing.h"\n#define HEADER "fake.h"\n#include HEADER\n',
    ),
    file(local, '#include "../include/shared/value.hpp"'),
    file(shared, "#pragma once"),
    file(c, '#include "local.h"'),
    file("native/src/fake.h", ""),
  ]);
  expect(result.edges).toEqual([
    edge(main, local),
    edge(main, shared),
    edge(local, shared),
    edge(c, local),
  ]);
});
