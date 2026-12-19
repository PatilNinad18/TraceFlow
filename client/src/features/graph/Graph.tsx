import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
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
        position: { x: (i % 4) * 255, y: Math.floor(i / 4) * 115 },
        data: { label: f.path },
        style: {
          width: 215,
          background:
            selected === f.path
              ? "#3730a3"
              : highlightedPaths.has(f.path)
                ? "#713f12"
                : "#202633",
          border: "1px solid " + (selected === f.path ? "#a5b4fc" : "#48536a"),
          color: "#e2e8f0",
          fontSize: 11,
        },
        selected: selected === f.path,
      })),
    [files, selected, highlightedPaths],
  );
  const flowEdges = useMemo<FlowEdge[]>(
    () =>
      edges
        .filter((e) => visiblePaths.has(e.source) && visiblePaths.has(e.target))
        .map((e) => ({
          id: JSON.stringify([e.source, e.target]),
          source: e.source,
          target: e.target,
          markerEnd: { type: MarkerType.ArrowClosed },
          style: {
            stroke: (
              cycleEdges
                ? cycleEdges.has(JSON.stringify([e.source, e.target]))
                : highlightedPaths.has(e.source) &&
                  highlightedPaths.has(e.target)
            )
              ? "#fbbf24"
              : "#74829d",
            strokeWidth: 1.6,
          },
        })),
    [edges, visiblePaths, highlightedPaths, cycleEdges],
  );
  return (
    <div className="graph">
      <ReactFlow
        nodes={nodes}
        edges={flowEdges}
        onNodeClick={(_, n) => onSelect(n.id)}
        fitView
        colorMode="dark"
        nodesDraggable={false}
      >
        <Background color="#344055" />
        <Controls />
        <MiniMap pannable zoomable />
      </ReactFlow>
      <div className="legend">
        ● Selected &nbsp; <span>● Potentially affected / cycle</span> &nbsp; →
        Imports
      </div>
    </div>
  );
}
