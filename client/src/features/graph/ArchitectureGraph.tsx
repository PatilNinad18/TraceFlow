import { useMemo, useState } from "react";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge as FlowEdge,
  type Node,
} from "@xyflow/react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  RotateCcw,
  ExternalLink,
} from "lucide-react";
import type { Edge, SourceFile } from "../../types";
import { architectureData, fileId, folderOf, moduleId } from "./architecture";

interface Props {
  files: SourceFile[];
  edges: Edge[];
  selected: string;
  highlight: string[];
  cyclePath?: string[];
  expanded: ReadonlySet<string>;
  onToggle: (folder: string) => void;
  selectedModule: string | null;
  onModuleSelect: (module: string | null) => void;
  onSelect: (path: string) => void;
  onOpenFile: () => void;
  onReset: () => void;
}

export function ArchitectureGraph({
  files,
  edges,
  selected,
  highlight,
  cyclePath,
  expanded,
  onToggle,
  selectedModule,
  onModuleSelect,
  onSelect,
  onOpenFile,
  onReset,
}: Props) {
  const [layoutVersion, setLayoutVersion] = useState(0);
  const data = useMemo(
    () => architectureData(files, edges, expanded),
    [files, edges, expanded],
  );
  const activeFolder = selectedModule ?? (selected ? folderOf(selected) : null);
  const connected =
    activeFolder === null
      ? new Set<string>()
      : (data.related.get(activeFolder) ?? new Set<string>());
  const highlightedFiles = new Set(highlight);
  const highlightedModules = new Set(
    files
      .filter((file) => highlightedFiles.has(file.path))
      .map((file) => folderOf(file.path)),
  );
  const columns = Math.max(1, Math.ceil(Math.sqrt(data.groups.length * 1.2)));
  const width = 258,
    horizontalGap = 70,
    verticalGap = 100;
  const nodes: Node[] = [];
  let rowY = 25;
  for (let start = 0; start < data.groups.length; start += columns) {
    const row = data.groups.slice(start, start + columns);
    let rowHeight = 0;
    row.forEach((group, column) => {
      const isExpanded = expanded.has(group.path);
      const selectedGroup = activeFolder === group.path;
      const emphasized =
        connected.has(group.path) || highlightedModules.has(group.path);
      const height = isExpanded ? 78 + group.files.length * 53 + 12 : 92;
      rowHeight = Math.max(rowHeight, height);
      nodes.push({
        id: moduleId(group.path),
        position: { x: 25 + column * (width + horizontalGap), y: rowY },
        data: {
          label: (
            <div
              className="architecture-module-label"
              title={`${group.path} · ${group.files.length} files · ${group.internal} internal imports`}
            >
              <div className="module-heading">
                {isExpanded ? <FolderOpen size={15} /> : <Folder size={15} />}
                <strong>
                  {group.path === "." ? "Repository root" : group.path}
                </strong>
                <button
                  className="nodrag nopan"
                  aria-label={`${isExpanded ? "Collapse" : "Expand"} ${group.path}`}
                  aria-expanded={isExpanded}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggle(group.path);
                    setLayoutVersion((value) => value + 1);
                  }}
                >
                  {isExpanded ? (
                    <ChevronDown size={14} />
                  ) : (
                    <ChevronRight size={14} />
                  )}
                </button>
              </div>
              <small>
                {group.files.length} files · {group.internal} internal imports
              </small>
            </div>
          ),
        },
        selected: selectedGroup,
        style: {
          width,
          height,
          padding: "10px 12px",
          display: "flex",
          alignItems: "flex-start",
          background: selectedGroup
            ? "#352b21"
            : emphasized
              ? "#2d2821"
              : "var(--surface)",
          border: `1px solid ${selectedGroup || emphasized ? "var(--accent)" : "var(--border)"}`,
          color: "var(--text)",
          borderRadius: 7,
          textAlign: "left",
          boxShadow: "var(--raised)",
        },
      });
      if (isExpanded)
        group.files.forEach((file, i) =>
          nodes.push({
            id: fileId(file.path),
            parentId: moduleId(group.path),
            extent: "parent",
            position: { x: 12, y: 71 + i * 53 },
            data: {
              label: (
                <span className="architecture-file-label" title={file.path}>
                  {file.path.split("/").at(-1)}
                </span>
              ),
            },
            selected: selected === file.path,
            style: {
              width: width - 24,
              minHeight: 39,
              padding: 7,
              background:
                selected === file.path
                  ? "var(--active)"
                  : highlightedFiles.has(file.path)
                    ? "#352b21"
                    : "var(--recessed)",
              border: `1px solid ${selected === file.path || highlightedFiles.has(file.path) ? "var(--accent)" : "var(--border)"}`,
              color: "var(--text)",
              borderRadius: 4,
            },
          }),
        );
    });
    rowY += rowHeight + verticalGap;
  }
  const project = (path: string) =>
    expanded.has(folderOf(path)) ? fileId(path) : moduleId(folderOf(path));
  const cycleEdges =
    cyclePath &&
    new Set(
      cyclePath
        .slice(1)
        .map((target, i) =>
          JSON.stringify([project(cyclePath[i]), project(target)]),
        ),
    );
  const flowEdges: FlowEdge[] = data.relationships.map((edge) => {
    const fromFolder = edge.source.startsWith("module:")
      ? edge.source.slice(7)
      : folderOf(edge.source.slice(5));
    const toFolder = edge.target.startsWith("module:")
      ? edge.target.slice(7)
      : folderOf(edge.target.slice(5));
    const highlighted = cycleEdges
      ? cycleEdges.has(JSON.stringify([edge.source, edge.target]))
      : (activeFolder !== null &&
          (fromFolder === activeFolder || toFolder === activeFolder)) ||
        (highlightedModules.has(fromFolder) &&
          highlightedModules.has(toFolder));
    return {
      id: JSON.stringify([edge.source, edge.target]),
      source: edge.source,
      target: edge.target,
      type: "smoothstep",
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: highlighted ? "#c18b55" : "#8799b1",
      },
      label: edge.fileLevel ? undefined : `${edge.count}`,
      labelStyle: { fill: "#d6b68c", fontSize: 10 },
      labelBgStyle: { fill: "#262522", fillOpacity: 1 },
      style: {
        stroke: highlighted ? "#c18b55" : "#8799b1",
        strokeWidth: highlighted ? 2 : 1.6,
        strokeDasharray: edge.fileLevel ? undefined : "5 3",
      },
      zIndex: edge.fileLevel ? 2 : 0,
      ariaLabel: `${edge.count} ${edge.fileLevel ? "file" : "aggregated"} import ${edge.count === 1 ? "relationship" : "relationships"}`,
    };
  });
  return (
    <div className="graph architecture-graph">
      <ReactFlow
        key={layoutVersion}
        nodes={nodes}
        edges={flowEdges}
        onNodeClick={(_, node) => {
          if (node.id.startsWith("module:")) onModuleSelect(node.id.slice(7));
          else {
            onModuleSelect(null);
            onSelect(node.id.slice(5));
          }
        }}
        fitView
        fitViewOptions={{ padding: 0.16, maxZoom: 1 }}
        minZoom={0.06}
        maxZoom={2.5}
        colorMode="dark"
        nodesDraggable={false}
      >
        <Background color="#37342f" />
        <Controls />
      </ReactFlow>
      <div className="architecture-tools">
        <div>
          <small>
            {data.groups.length} modules · {files.length} files
          </small>
          {selectedModule !== null && (
            <button
              title={`Selected module: ${selectedModule}`}
              onClick={() => onModuleSelect(null)}
            >
              Module: {selectedModule === "." ? "Root" : selectedModule} ×
            </button>
          )}
        </div>
        <div>
          <button
            onClick={() => {
              onReset();
              setLayoutVersion((n) => n + 1);
            }}
          >
            <RotateCcw size={13} /> Reset layout
          </button>
          {selected && (
            <button onClick={onOpenFile}>
              <ExternalLink size={13} /> Open selected file
            </button>
          )}
        </div>
      </div>
      <div className="legend architecture-legend">
        <i /> Module / file · Dashed: aggregated imports · Solid: exact imports
      </div>
    </div>
  );
}
