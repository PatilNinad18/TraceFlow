import { extname } from "node:path";
import { parse, type ParserOptions } from "@babel/parser";
import type { ImportReference, SourceFile } from "./types.js";
/** Extract static import and re-export specifiers from the file's AST; preserve source order. Ignore dynamic imports. */
export function parseDependencies(file: SourceFile): ImportReference[] {
  const extension = extname(file.path).toLowerCase();
  const plugins: NonNullable<ParserOptions["plugins"]> = [];
  if (/^\.(?:[cm]?ts|tsx)$/.test(extension)) plugins.push("typescript");
  if ([".js", ".jsx", ".tsx"].includes(extension)) plugins.push("jsx");

  const { program } = parse(file.content, {
    sourceType: "unambiguous",
    sourceFilename: file.path,
    plugins,
  });
  const references: ImportReference[] = [];
  for (const statement of program.body) {
    if (statement.type === "ImportDeclaration") {
      references.push({ specifier: statement.source.value, kind: "import" });
    } else if (
      (statement.type === "ExportNamedDeclaration" ||
        statement.type === "ExportAllDeclaration") &&
      statement.source
    ) {
      references.push({ specifier: statement.source.value, kind: "export" });
    }
  }
  return references;
}
