import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MarkerType,
  type Node,
  type Edge as FlowEdge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { SourceFile, Edge } from "../../types";
export function Graph({
  files,
  edges,
  selected,
  highlight,
  cyclePath,
  onSelect,
}: {
  files: SourceFile[];
  edges: Edge[];
  selected: string;
  highlight: string[];
  cyclePath?: string[];
  onSelect: (path: string) => void;
}) {
  const columns = Math.max(1, Math.ceil(Math.sqrt(files.length * 0.8)));
  const visiblePaths = useMemo(
    () => new Set(files.map((file) => file.path)),
    [files],
  );
  const highlightedPaths = useMemo(() => new Set(highlight), [highlight]);
  const cycleEdges = useMemo(
    () =>
      cyclePath &&
      new Set(
        cyclePath
          .slice(1)
          .map((target, i) => JSON.stringify([cyclePath[i], target])),
      ),
    [cyclePath],
  );
  const nodes = useMemo<Node[]>(
    () =>
      files.map((f, i) => ({
        id: f.path,
        position: {
          x: (i % columns) * 255,
          y: Math.floor(i / columns) * 115,
        },
        data: { label: f.path },
        style: {
          width: 215,
          background:
            selected === f.path
              ? "#3e3023"
              : highlightedPaths.has(f.path)
                ? "#503a27"
                : "#262522",
          border: "1px solid " + (selected === f.path ? "#d6b68c" : "#514a40"),
          color: "#eae6df",
          fontSize: 11,
        },
        selected: selected === f.path,
      })),
    [files, columns, selected, highlightedPaths],
  );
  const flowEdges = useMemo<FlowEdge[]>(
    () =>
      edges
        .filter((e) => visiblePaths.has(e.source) && visiblePaths.has(e.target))
        .map((e) => {
          const color = (
            cycleEdges
              ? cycleEdges.has(JSON.stringify([e.source, e.target]))
              : highlightedPaths.has(e.source) && highlightedPaths.has(e.target)
          )
            ? "#c18b55"
            : "#8799b1";
          return {
            id: JSON.stringify([e.source, e.target]),
            source: e.source,
            target: e.target,
            markerEnd: { type: MarkerType.ArrowClosed, color },
            style: {
              stroke: color,
              strokeWidth: 1.8,
            },
          };
        }),
    [edges, visiblePaths, highlightedPaths, cycleEdges],
  );
  return (
    <div className="graph">
      <ReactFlow
        nodes={nodes}
        edges={flowEdges}
        onNodeClick={(_, n) => onSelect(n.id)}
        fitView
        fitViewOptions={{ padding: 0.12, maxZoom: 1 }}
        minZoom={0.1}
        colorMode="dark"
        nodesDraggable={false}
      >
        <Background color="#37342f" />
        <Controls />
      </ReactFlow>
      <div className="legend">
        {nodes.length} files · {flowEdges.length} imports &nbsp; ● Selected
        &nbsp; <span>● Potentially affected / cycle</span> &nbsp; → Imports
      </div>
    </div>
  );
}
