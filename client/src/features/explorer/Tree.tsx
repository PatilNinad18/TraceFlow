import type { SourceFile } from "../../types";
import { fileLanguage } from "./fileLanguage";
interface Branch {
  folders: Record<string, Branch>;
  files: SourceFile[];
}
export function Tree({
  files,
  selected,
  onSelect,
}: {
  files: SourceFile[];
  selected: string;
  onSelect: (path: string) => void;
}) {
  const root: Branch = { folders: Object.create(null), files: [] };
  for (const file of files) {
    const parts = file.path.split("/");
    let branch = root;
    for (const folder of parts.slice(0, -1)) {
      branch.folders[folder] ??= { folders: Object.create(null), files: [] };
      branch = branch.folders[folder];
    }
    branch.files.push(file);
  }
  function render(branch: Branch) {
    return (
      <>
        {Object.entries(branch.folders).map(([name, next]) => (
          <details key={name} open>
            <summary>{name}</summary>
            <div className="indent">{render(next)}</div>
          </details>
        ))}
        {branch.files.map((f) => (
          <button
            className={"treefile " + (f.path === selected ? "active" : "")}
            key={f.path}
            onClick={() => onSelect(f.path)}
          >
            <span className="filetype">{fileLanguage(f.path).label}</span>
            {f.path.split("/").pop()}
          </button>
        ))}
      </>
    );
  }
  return <>{render(root)}</>;
}
