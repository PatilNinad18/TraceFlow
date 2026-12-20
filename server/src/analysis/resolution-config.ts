import { posix } from "node:path";
import ts from "typescript";
import { resolveImport } from "./import-resolver.js";
import type { SourceFile } from "./types.js";

export const isResolutionConfig = (path: string) =>
  /(?:^|\/)(?:tsconfig|jsconfig)(?:\.[^/]+)?\.json$/i.test(path);

/** Resolve configured aliases entirely within the fetched repository snapshot. */
export function createImportResolver(
  files: SourceFile[],
  configs: SourceFile[],
) {
  const paths = new Set(files.map(({ path }) => path));
  const virtual = (path: string) => posix.resolve("/", path);
  const contents = new Map(
    [...files, ...configs].map((file) => [virtual(file.path), file.content]),
  );
  const originalPaths = new Map(files.map(({ path }) => [virtual(path), path]));
  const host = {
    useCaseSensitiveFileNames: true,
    fileExists: (path: string) => contents.has(virtual(path)),
    readFile: (path: string) => contents.get(virtual(path)),
    readDirectory: () => [],
    getCurrentDirectory: () => "/",
  };
  const parsed = new Map<
    string,
    { options: ts.CompilerOptions; cache: ts.ModuleResolutionCache } | null
  >();
  const byFolder = new Map<string, string | null>();

  function nearestConfig(folder: string): string | null {
    if (byFolder.has(folder)) return byFolder.get(folder)!;
    const candidates = ["tsconfig.json", "jsconfig.json"].map((name) =>
      posix.join(folder, name),
    );
    const config =
      candidates.find(host.fileExists) ??
      (folder === "/" ? null : nearestConfig(posix.dirname(folder)));
    byFolder.set(folder, config);
    return config;
  }

  return (importer: string, specifier: string): string | null => {
    if (/^\.{1,2}(?:\/|$)/.test(specifier))
      return resolveImport(importer, specifier, paths);
    if (specifier.startsWith("/") || !configs.length) return null;
    const config = nearestConfig(posix.dirname(virtual(importer)));
    if (!config) return null;
    if (!parsed.has(config)) {
      const json = ts.parseConfigFileTextToJson(config, host.readFile(config)!);
      const options = json.error
        ? undefined
        : ts.parseJsonConfigFileContent(
            json.config,
            host,
            posix.dirname(config),
            undefined,
            config,
          ).options;
      parsed.set(
        config,
        options && (options.paths || options.baseUrl)
          ? {
              options,
              cache: ts.createModuleResolutionCache(
                "/",
                (path) => path,
                options,
              ),
            }
          : null,
      );
    }
    const project = parsed.get(config);
    if (!project) return null;
    const result = ts.resolveModuleName(
      specifier,
      virtual(importer),
      project.options,
      host,
      project.cache,
    ).resolvedModule;
    return result
      ? (originalPaths.get(virtual(result.resolvedFileName)) ?? null)
      : null;
  };
}
