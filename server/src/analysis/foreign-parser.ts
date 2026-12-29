import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { Language as Grammar, Node } from "@vscode/tree-sitter-wasm";
import type { SourceLanguage } from "./languages.js";
import type { ImportReference, ParsedSource, SourceFile } from "./types.js";

type ForeignLanguage = Exclude<SourceLanguage, "javascript">;
const loadModule = createRequire(import.meta.url);
const { Parser, Language }: typeof import("@vscode/tree-sitter-wasm") =
  loadModule("@vscode/tree-sitter-wasm");
const wasmDirectory = dirname(loadModule.resolve("@vscode/tree-sitter-wasm"));
await Parser.init();
const grammars = new Map<ForeignLanguage, Grammar>();
for (const language of ["python", "java", "go", "rust", "cpp"] as const) {
  grammars.set(
    language,
    await Language.load(join(wasmDirectory, `tree-sitter-${language}.wasm`)),
  );
}

const field = (node: Node, name: string) => node.childForFieldName(name);
const reference = (specifier: string): ImportReference => ({
  specifier,
  kind: "import",
});

function pythonImports(root: Node): ImportReference[] {
  const result: ImportReference[] = [];
  for (const node of root.descendantsOfType([
    "import_statement",
    "import_from_statement",
  ])) {
    if (!node || node.hasError) continue;
    const module = field(node, "module_name")?.text;
    if (
      module &&
      node.namedChildren.some((child) => child?.type === "wildcard_import")
    ) {
      result.push(reference(module));
    }
    for (const name of node.childrenForFieldName("name")) {
      if (!name) continue;
      const imported =
        name.type === "aliased_import" ? field(name, "name")?.text : name.text;
      if (!imported) continue;
      if (module)
        result.push({
          ...reference(
            `${module}${module.endsWith(".") ? "" : "."}${imported}`,
          ),
          mode: "python-from",
          context: module,
        });
      else result.push(reference(imported));
    }
  }
  return result;
}

function javaSource(root: Node): ParsedSource {
  const imports: ImportReference[] = [];
  let javaPackage = "";
  const javaTypes: string[] = [];
  for (const node of root.namedChildren) {
    if (!node || node.hasError) continue;
    if (node.type === "package_declaration") {
      javaPackage =
        node.namedChildren
          .find(
            (child) =>
              child?.type === "identifier" ||
              child?.type === "scoped_identifier",
          )
          ?.text.replace(/\s+/g, "") ?? "";
    } else if (node.type === "import_declaration") {
      const name = node.namedChildren.find(
        (child) =>
          child?.type === "identifier" || child?.type === "scoped_identifier",
      );
      if (name)
        imports.push(
          reference(
            name.text.replace(/\s+/g, "") +
              (node.namedChildren.some((child) => child?.type === "asterisk")
                ? ".*"
                : ""),
          ),
        );
    } else if (
      [
        "class_declaration",
        "interface_declaration",
        "enum_declaration",
        "record_declaration",
        "annotation_type_declaration",
      ].includes(node.type)
    ) {
      const name = field(node, "name")?.text;
      if (name) javaTypes.push(name);
    }
  }
  return { imports, javaPackage, javaTypes };
}

function goImports(root: Node): ImportReference[] {
  const result: ImportReference[] = [];
  for (const node of root.descendantsOfType("import_spec")) {
    if (!node || node.hasError) continue;
    const path = field(node, "path");
    if (!path) continue;
    // Go raw strings are literal; JSON handles the common interpreted string escapes.
    try {
      const specifier =
        path.type === "raw_string_literal"
          ? path.text.slice(1, -1)
          : JSON.parse(path.text);
      if (typeof specifier === "string") result.push(reference(specifier));
    } catch {
      /* Nonstandard escaped paths are intentionally unresolved. */
    }
  }
  return result;
}

function rustUse(node: Node, prefix = ""): string[] {
  const qualify = (name: string) => (prefix ? `${prefix}::${name}` : name);
  if (node.hasError) return [];
  if (node.type === "use_list")
    return node.namedChildren.flatMap((child) =>
      child ? rustUse(child, prefix) : [],
    );
  if (node.type === "scoped_use_list") {
    const path = field(node, "path"),
      list = field(node, "list");
    return list
      ? rustUse(list, path ? qualify(path.text.replace(/\s+/g, "")) : prefix)
      : [];
  }
  if (node.type === "use_as_clause") {
    const path = field(node, "path");
    return path ? rustUse(path, prefix) : [];
  }
  if (node.type === "use_wildcard") {
    const path = node.namedChildren[0];
    return path
      ? [qualify(path.text.replace(/\s+/g, ""))]
      : prefix
        ? [prefix]
        : [];
  }
  if (node.type === "self" && prefix) return [prefix];
  return [qualify(node.text.replace(/\s+/g, ""))];
}

function rustScope(node: Node) {
  const parents: string[] = [];
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === "mod_item" && field(parent, "body")) {
      const name = field(parent, "name")?.text;
      if (name) parents.unshift(name);
    }
  }
  return parents.join("::");
}

function rustImports(root: Node): ImportReference[] {
  const result: ImportReference[] = [];
  for (const node of root.descendantsOfType(["mod_item", "use_declaration"])) {
    if (!node || node.hasError) continue;
    const context = rustScope(node);
    if (node.type === "mod_item" && !field(node, "body")) {
      const name = field(node, "name")?.text;
      if (!name) continue;
      let customPath: string | undefined;
      for (
        let sibling = node.previousNamedSibling;
        sibling?.type === "attribute_item";
        sibling = sibling.previousNamedSibling
      ) {
        const attribute = sibling.namedChildren[0];
        if (attribute?.namedChildren[0]?.text === "path") {
          const value = field(attribute, "value");
          if (value?.type === "string_literal")
            customPath = value.text.slice(1, -1);
          else customPath = "";
          break;
        }
      }
      if (customPath !== undefined) {
        if (customPath && !context)
          result.push({ ...reference(customPath), mode: "rust-path" });
      } else result.push({ ...reference(name), mode: "rust-mod", context });
    } else if (node.type === "use_declaration") {
      const argument = field(node, "argument");
      if (argument)
        for (const specifier of rustUse(argument))
          result.push({ ...reference(specifier), context });
    }
  }
  return result;
}

function cppImports(root: Node): ImportReference[] {
  return root.descendantsOfType("preproc_include").flatMap((node) => {
    if (!node) return [];
    const path = field(node, "path");
    return !node.hasError &&
      path &&
      ["string_literal", "system_lib_string"].includes(path.type)
      ? [reference(path.text)]
      : [];
  });
}

export function parseForeignSource(
  file: SourceFile,
  language: ForeignLanguage,
): ParsedSource {
  const parser = new Parser();
  try {
    parser.setLanguage(grammars.get(language)!);
    // Preprocessor directives terminate at the line boundary, including at EOF.
    const content =
      language === "cpp" && !file.content.endsWith("\n")
        ? `${file.content}\n`
        : file.content;
    const tree = parser.parse(content);
    if (!tree) throw new SyntaxError(`Unable to parse ${file.path}`);
    try {
      const root = tree.rootNode;
      if (language === "java") return javaSource(root);
      const extract = {
        python: pythonImports,
        go: goImports,
        rust: rustImports,
        cpp: cppImports,
      }[language];
      return { imports: extract(root) };
    } finally {
      tree.delete();
    }
  } finally {
    parser.delete();
  }
}
