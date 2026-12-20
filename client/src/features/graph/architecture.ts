import type { Edge, SourceFile } from "../../types";

export interface ModuleGroup {
  path: string;
  files: SourceFile[];
  internal: number;
}
export interface ModuleRelationship {
  source: string;
  target: string;
  count: number;
  fileLevel: boolean;
}
export const folderOf = (path: string) =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
export const moduleId = (path: string) => `module:${path}`;
export const fileId = (path: string) => `file:${path}`;

/** Group real visible files by their parent directory and project every edge onto its visible endpoints. */
export function architectureData(
  files: SourceFile[],
  edges: Edge[],
  expanded: ReadonlySet<string>,
) {
  const groups = new Map<string, ModuleGroup>();
  const fileFolders = new Map<string, string>();
  const related = new Map<string, Set<string>>();
  for (const file of files) {
    const path = folderOf(file.path);
    fileFolders.set(file.path, path);
    const group = groups.get(path) ?? { path, files: [], internal: 0 };
    group.files.push(file);
    groups.set(path, group);
    related.set(path, new Set());
  }
  const relationships = new Map<string, ModuleRelationship>();
  for (const edge of edges) {
    const sourceFolder = fileFolders.get(edge.source);
    const targetFolder = fileFolders.get(edge.target);
    if (sourceFolder === undefined || targetFolder === undefined) continue;
    if (sourceFolder === targetFolder) {
      groups.get(sourceFolder)!.internal++;
      // Closed modules show their internal edge count. Expansion reveals each directed edge.
      if (!expanded.has(sourceFolder)) continue;
    } else {
      related.get(sourceFolder)!.add(targetFolder);
      related.get(targetFolder)!.add(sourceFolder);
    }
    const sourceExpanded = expanded.has(sourceFolder);
    const targetExpanded = expanded.has(targetFolder);
    const source = sourceExpanded
      ? fileId(edge.source)
      : moduleId(sourceFolder);
    const target = targetExpanded
      ? fileId(edge.target)
      : moduleId(targetFolder);
    const key = JSON.stringify([source, target]);
    const relationship = relationships.get(key);
    if (relationship) relationship.count++;
    else
      relationships.set(key, {
        source,
        target,
        count: 1,
        fileLevel: sourceExpanded && targetExpanded,
      });
  }
  return {
    groups: [...groups.values()].sort((a, b) => a.path.localeCompare(b.path)),
    relationships: [...relationships.values()],
    related,
  };
}
