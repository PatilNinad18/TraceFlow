import { posix } from "node:path";

const extensions = [
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
];

/** Resolve a relative specifier against repository POSIX paths, including supported extensions and index files. Return null for external or unresolved modules. */
export function resolveImport(
  importer: string,
  specifier: string,
  paths: ReadonlySet<string>,
): string | null {
  if (!/^\.{1,2}(?:\/|$)/.test(specifier)) return null;

  const base = posix.join(posix.dirname(importer), specifier);
  if (posix.isAbsolute(base) || base === ".." || base.startsWith("../")) {
    return null;
  }

  const directoryOnly = /\/$|(?:^|\/)\.{1,2}$/.test(specifier);
  if (!directoryOnly) {
    if (paths.has(base)) return base;
    const extension = posix.extname(base);
    // TypeScript ESM commonly imports the emitted JavaScript filename.
    if (/\.(?:[cm]?ts|tsx)$/.test(importer)) {
      const substitutions: Record<string, string[]> = {
        ".js": [".ts", ".tsx"],
        ".jsx": [".tsx"],
        ".mjs": [".mts"],
        ".cjs": [".cts"],
      };
      for (const replacement of substitutions[extension] ?? []) {
        const candidate = base.slice(0, -extension.length) + replacement;
        if (paths.has(candidate)) return candidate;
      }
    }
    if (!extensions.includes(extension)) {
      for (const extension of extensions) {
        const candidate = base + extension;
        if (paths.has(candidate)) return candidate;
      }
    }
  }

  for (const extension of extensions) {
    const candidate = posix.join(base, "index" + extension);
    if (paths.has(candidate)) return candidate;
  }
  return null;
}
