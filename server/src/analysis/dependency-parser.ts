import { extname } from "node:path";
import { createRequire } from "node:module";
import { parse, type ParserOptions } from "@babel/parser";
import type { ImportReference, ParsedSource, SourceFile } from "./types.js";
import { sourceLanguage } from "./languages.js";
import { parseForeignSource } from "./foreign-parser.js";
const traverse: typeof import("@babel/traverse").default = createRequire(
  import.meta.url,
)("@babel/traverse").default;

/** Extract literal imports, re-exports and unshadowed CommonJS requires in source order. */
function parseJavaScriptDependencies(file: SourceFile): ImportReference[] {
  const extension = extname(file.path).toLowerCase();
  const plugins: NonNullable<ParserOptions["plugins"]> = [];
  if (/^\.(?:[cm]?ts|tsx)$/.test(extension)) plugins.push("typescript");
  if ([".js", ".jsx", ".tsx"].includes(extension)) plugins.push("jsx");

  const ast = parse(file.content, {
    sourceType: "unambiguous",
    sourceFilename: file.path,
    plugins,
    createImportExpressions: true,
  });
  const references: ImportReference[] = [];
  traverse(ast, {
    ImportDeclaration({ node }) {
      references.push({ specifier: node.source.value, kind: "import" });
    },
    ExportNamedDeclaration({ node }) {
      if (node.source)
        references.push({ specifier: node.source.value, kind: "export" });
    },
    ExportAllDeclaration({ node }) {
      references.push({ specifier: node.source.value, kind: "export" });
    },
    ImportExpression({ node }) {
      if (node.source.type === "StringLiteral")
        references.push({ specifier: node.source.value, kind: "import" });
    },
    CallExpression({ node, scope }) {
      if (
        node.callee.type === "Identifier" &&
        node.callee.name === "require" &&
        !scope.hasBinding("require", true) &&
        node.arguments.length === 1 &&
        node.arguments[0].type === "StringLiteral"
      ) {
        references.push({ specifier: node.arguments[0].value, kind: "import" });
      }
    },
  });
  return references;
}

export function parseSource(file: SourceFile): ParsedSource {
  const language = sourceLanguage(file.path);
  if (!language) throw new SyntaxError(`Unsupported source file: ${file.path}`);
  return language === "javascript"
    ? { imports: parseJavaScriptDependencies(file) }
    : parseForeignSource(file, language);
}

export function parseDependencies(file: SourceFile): ImportReference[] {
  return parseSource(file).imports;
}
