import { posix } from "node:path";

export type SourceLanguage =
  "javascript" | "python" | "java" | "go" | "rust" | "cpp";

const extensions: Record<string, SourceLanguage> = {
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".ts": "javascript",
  ".tsx": "javascript",
  ".mts": "javascript",
  ".cts": "javascript",
  ".py": "python",
  ".pyi": "python",
  ".java": "java",
  ".go": "go",
  ".rs": "rust",
  ".c": "cpp",
  ".h": "cpp",
  ".cc": "cpp",
  ".cpp": "cpp",
  ".cxx": "cpp",
  ".hh": "cpp",
  ".hpp": "cpp",
  ".hxx": "cpp",
};

export function sourceLanguage(path: string): SourceLanguage | undefined {
  const extension = posix.extname(path).toLowerCase();
  return Object.hasOwn(extensions, extension)
    ? extensions[extension]
    : undefined;
}

const isScriptConfig = (path: string) =>
  /(?:^|\/)(?:tsconfig|jsconfig)(?:\.[^/]+)?\.json$/i.test(path);

export function isResolutionConfig(path: string) {
  return (
    isScriptConfig(path) ||
    /(?:^|\/)(?:go\.mod|Cargo\.toml|pyproject\.toml|setup\.cfg)$/.test(path)
  );
}

export function isSupportedEntry(path: string) {
  const language = sourceLanguage(path);
  if (!language && !isResolutionConfig(path)) return false;
  if (
    /(^|\/)(node_modules|dist|build|coverage|generated|vendor|\.next|\.git)(\/|$)|\.min\./i.test(
      path,
    )
  )
    return false;
  if (language === "javascript" || isScriptConfig(path)) return true;
  if (/(^|\/)(\.venv|venv|__pycache__|\.tox|\.gradle)(\/|$)/i.test(path))
    return false;
  // Cargo and Maven generate target directories alongside their source directories.
  const folders = path.split("/").slice(0, -1);
  const target = folders.indexOf("target");
  return target < 0 || folders.slice(0, target).includes("src");
}
