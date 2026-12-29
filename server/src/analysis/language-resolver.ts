import { posix } from "node:path";
import { sourceLanguage } from "./languages.js";
import { createImportResolver } from "./resolution-config.js";
import type { ImportReference, ParsedSource, SourceFile } from "./types.js";

function ancestors(folder: string): string[] {
  const paths = [folder];
  while (folder !== ".") {
    folder = posix.dirname(folder);
    paths.push(folder);
  }
  return paths;
}

function safeJoin(base: string, path: string): string | null {
  if (posix.isAbsolute(path) || path.includes("\\")) return null;
  const result = posix.join(base, path);
  return result === ".." || result.startsWith("../") ? null : result;
}

function unique(values: string[]) {
  return [...new Set(values)];
}

export function createDependencyResolver(
  files: SourceFile[],
  configs: SourceFile[],
  parsed: Map<string, ParsedSource>,
) {
  const paths = new Set(files.map(({ path }) => path));
  const configPaths = new Set(configs.map(({ path }) => path));
  const resolveJavaScript = createImportResolver(
    files.filter(({ path }) => sourceLanguage(path) === "javascript"),
    configs,
  );

  const goModules = configs
    .flatMap(({ path, content }) => {
      if (posix.basename(path) !== "go.mod") return [];
      const match = content.match(/^\s*module\s+([^\s]+)(?:\s|$)/m);
      return match
        ? [{ name: match[1].replace(/^"|"$/g, ""), root: posix.dirname(path) }]
        : [];
    })
    .sort((a, b) => b.name.length - a.name.length);
  const goPackages = new Map<string, string[]>();
  const javaTypes = new Map<string, string[]>();
  const javaPackages = new Map<string, string[]>();
  const javaRoots = new Map<string, string>();

  function add(index: Map<string, string[]>, name: string, path: string) {
    const entries = index.get(name) ?? [];
    entries.push(path);
    index.set(name, entries);
  }

  for (const { path } of files) {
    if (sourceLanguage(path) === "go" && !path.endsWith("_test.go")) {
      add(goPackages, posix.dirname(path), path);
    } else if (sourceLanguage(path) === "java") {
      const metadata = parsed.get(path);
      if (!metadata?.javaTypes?.length) continue;
      const pkg = metadata.javaPackage ?? "";
      const directory = posix.dirname(path);
      const suffix = pkg.replaceAll(".", "/");
      javaRoots.set(
        path,
        suffix && (directory === suffix || directory.endsWith(`/${suffix}`))
          ? directory.slice(0, -suffix.length).replace(/\/$/, "") || "."
          : directory,
      );
      add(javaPackages, pkg, path);
      for (const name of metadata.javaTypes)
        add(javaTypes, pkg ? `${pkg}.${name}` : name, path);
    }
  }

  function pythonFile(base: string) {
    return [
      posix.join(base, "__init__.py"),
      `${base}.py`,
      posix.join(base, "__init__.pyi"),
      `${base}.pyi`,
    ].find((path) => paths.has(path));
  }

  function pythonRoots(importer: string) {
    const directory = posix.dirname(importer);
    let packageRoot = directory;
    while (
      packageRoot !== "." &&
      (paths.has(posix.join(packageRoot, "__init__.py")) ||
        paths.has(posix.join(packageRoot, "__init__.pyi")))
    )
      packageRoot = posix.dirname(packageRoot);
    const projects = ancestors(directory).filter(
      (path) =>
        configPaths.has(posix.join(path, "pyproject.toml")) ||
        configPaths.has(posix.join(path, "setup.cfg")),
    );
    return unique([
      packageRoot,
      ...projects.flatMap((root) => [posix.join(root, "src"), root]),
      "src",
      ".",
      ...ancestors(directory),
    ]);
  }

  function pythonBase(importer: string, specifier: string, root: string) {
    const match = specifier.match(/^\.+/);
    if (!match) return safeJoin(root, specifier.replaceAll(".", "/"));
    let directory = posix.dirname(importer);
    const folders = ancestors(directory);
    const packageAncestor = [...folders]
      .reverse()
      .find(
        (folder) =>
          paths.has(posix.join(folder, "__init__.py")) ||
          paths.has(posix.join(folder, "__init__.pyi")),
      );
    const project = folders.find(
      (folder) =>
        configPaths.has(posix.join(folder, "pyproject.toml")) ||
        configPaths.has(posix.join(folder, "setup.cfg")),
    );
    const boundary =
      packageAncestor !== undefined
        ? posix.dirname(packageAncestor)
        : (folders.find((folder) => posix.basename(folder) === "src") ??
          project ??
          ".");
    if (directory === boundary) return null;
    for (let i = 1; i < match[0].length; i++) {
      if (directory === ".") return null;
      directory = posix.dirname(directory);
      if (directory === boundary) return null;
    }
    return safeJoin(
      directory,
      specifier.slice(match[0].length).replaceAll(".", "/"),
    );
  }

  function resolvePython(importer: string, ref: ImportReference): string[] {
    const roots = ref.specifier.startsWith(".") ? ["."] : pythonRoots(importer);
    for (const root of roots) {
      const base = ref.context ? pythonBase(importer, ref.context, root) : null;
      const parent = base === null ? undefined : pythonFile(base);
      if (parent && !/\/__init__\.pyi?$|^__init__\.pyi?$/.test(parent))
        return [parent];
      const candidate = pythonBase(importer, ref.specifier, root);
      const target = candidate === null ? undefined : pythonFile(candidate);
      if (target || parent) return [target ?? parent!];
    }
    return [];
  }

  function resolveJava(importer: string, specifier: string): string[] {
    function choose(candidates: string[], wildcard: boolean) {
      const sameRoot = candidates.filter(
        (path) => javaRoots.get(path) === javaRoots.get(importer),
      );
      const matches = unique(sameRoot.length ? sameRoot : candidates);
      if (wildcard)
        return new Set(matches.map((path) => javaRoots.get(path))).size === 1
          ? matches
          : [];
      return matches.length === 1 ? matches : [];
    }
    const wildcard = specifier.endsWith(".*");
    let name = wildcard ? specifier.slice(0, -2) : specifier;
    const exact = javaTypes.get(name);
    if (exact) return choose(exact, false);
    if (wildcard && javaPackages.has(name))
      return choose(javaPackages.get(name)!, true);
    // Static members and nested classes depend on the file declaring the enclosing type.
    while (name.includes(".")) {
      name = name.slice(0, name.lastIndexOf("."));
      const matches = javaTypes.get(name);
      if (matches) return choose(matches, false);
    }
    return [];
  }

  function resolveGo(importer: string, specifier: string): string[] {
    if (/^\.{1,2}(?:\/|$)/.test(specifier)) {
      const directory = safeJoin(posix.dirname(importer), specifier);
      return directory && directory !== posix.dirname(importer)
        ? (goPackages.get(directory) ?? [])
        : [];
    }
    const matching = goModules.filter(
      ({ name }) => specifier === name || specifier.startsWith(`${name}/`),
    );
    if (!matching.length) return [];
    const mostSpecific = matching.filter(
      ({ name }) => name.length === matching[0].name.length,
    );
    const nearest = ancestors(posix.dirname(importer)).find((path) =>
      mostSpecific.some((module) => module.root === path),
    );
    const preferred = nearest
      ? mostSpecific.filter(({ root }) => root === nearest)
      : mostSpecific;
    if (preferred.length !== 1) return [];
    const module = preferred[0];
    const directory = safeJoin(
      module.root,
      specifier.slice(module.name.length).replace(/^\//, ""),
    );
    return directory && directory !== posix.dirname(importer)
      ? (goPackages.get(directory) ?? [])
      : [];
  }

  function resolveCpp(importer: string, specifier: string): string[] {
    const quoted = specifier.startsWith('"');
    const name = specifier.slice(1, -1);
    const includeRoots = ancestors(posix.dirname(importer)).map((root) =>
      posix.join(root, "include"),
    );
    const roots = unique([
      ...(quoted ? [posix.dirname(importer)] : []),
      ...includeRoots,
      ".",
    ]);
    for (const root of roots) {
      const target = safeJoin(root, name);
      if (target && sourceLanguage(target) === "cpp" && paths.has(target))
        return [target];
    }
    return [];
  }

  function rustRoot(importer: string) {
    const directory = posix.dirname(importer);
    if (posix.basename(directory) === "bin") return directory;
    return (
      ancestors(directory).find(
        (candidate) =>
          paths.has(posix.join(candidate, "lib.rs")) ||
          paths.has(posix.join(candidate, "main.rs")),
      ) ?? directory
    );
  }

  function rustFile(base: string) {
    return [`${base}.rs`, posix.join(base, "mod.rs")].find((candidate) =>
      paths.has(candidate),
    );
  }

  function resolveRust(importer: string, ref: ImportReference): string[] {
    const directory = posix.dirname(importer),
      basename = posix.basename(importer);
    const root = rustRoot(importer);
    let module =
      ["lib.rs", "main.rs", "mod.rs"].includes(basename) ||
      posix.basename(directory) === "bin"
        ? directory
        : posix.join(directory, posix.basename(importer, ".rs"));
    if (ref.context) module = posix.join(module, ...ref.context.split("::"));
    if (ref.mode === "rust-path") {
      const path = safeJoin(directory, ref.specifier);
      return path && sourceLanguage(path) === "rust" && paths.has(path)
        ? [path]
        : [];
    }
    if (ref.mode === "rust-mod") {
      const base = safeJoin(module, ref.specifier);
      const path = base && rustFile(base);
      return path ? [path] : [];
    }
    const parts = ref.specifier.split("::");
    let base = module;
    if (parts[0] === "crate") {
      base = root;
      parts.shift();
    } else if (parts[0] === "self") parts.shift();
    else if (parts[0] === "super") {
      while (parts[0] === "super") {
        if (base === root || base === ".") return [];
        base = posix.dirname(base);
        parts.shift();
      }
    } else {
      // A bare Rust path can refer to an external crate. Resolve only explicitly declared local modules.
      const declared = parsed
        .get(importer)
        ?.imports.some(
          (entry) =>
            entry.mode === "rust-mod" &&
            entry.specifier === parts[0] &&
            (entry.context ?? "") === (ref.context ?? ""),
        );
      if (!declared) return [];
    }
    while (parts.length) {
      const candidate = safeJoin(base, parts.join("/"));
      const path = candidate && rustFile(candidate);
      if (path) return [path];
      parts.pop();
    }
    return [];
  }

  return (importer: string, ref: ImportReference): string[] => {
    const language = sourceLanguage(importer);
    switch (language) {
      case "javascript": {
        const target = resolveJavaScript(importer, ref.specifier);
        return target ? [target] : [];
      }
      case "python":
        return resolvePython(importer, ref);
      case "java":
        return resolveJava(importer, ref.specifier);
      case "go":
        return resolveGo(importer, ref.specifier);
      case "rust":
        return resolveRust(importer, ref);
      case "cpp":
        return resolveCpp(importer, ref.specifier);
      default:
        return [];
    }
  };
}
