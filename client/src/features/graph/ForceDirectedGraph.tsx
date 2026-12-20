import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ForceGraph, { type ForceGraphMethods } from "react-force-graph-2d";
import { forceCollide, forceManyBody, forceX, forceY } from "d3-force";
import { Maximize, Minimize, Minus, Plus, RotateCcw, Scan } from "lucide-react";
import type { Edge, Impact, SourceFile } from "../../types";
import {
  forceSnapshot,
  graphHighlights,
  importance,
  nodeRadius,
  visibleGraph,
  type ForceLink,
  type ForceMode,
  type ForceNode,
  type SizeMetric,
} from "./forceGraphData";
import "./force-graph.css";

const metricLabels: Record<SizeMetric, string> = {
  incoming: "Incoming dependencies",
  outgoing: "Outgoing dependencies",
  total: "Total connections",
  uniform: "Uniform size",
};
const rings = {
  selected: "#f4eadb",
  direct: "#ffc781",
  transitive: "#91c8f4",
  cycle: "#ffc781",
  normal: "",
};

interface Props {
  allFiles: SourceFile[];
  files: SourceFile[];
  edges: Edge[];
  selected: string;
  mode: ForceMode;
  impact?: Impact;
  cyclePath?: string[];
  onSelect: (path: string) => void;
}

export function ForceDirectedGraph({
  allFiles,
  files,
  edges,
  selected,
  mode,
  impact,
  cyclePath,
  onSelect,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<ForceGraphMethods<ForceNode, ForceLink>>();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [metric, setMetric] = useState<SizeMetric>("incoming");
  const [allLabels, setAllLabels] = useState(false);
  const [clustering, setClustering] = useState(true);
  const [hovered, setHovered] = useState("");
  const [focusedModule, setFocusedModule] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [legendOpen, setLegendOpen] = useState(true);
  const fitPending = useRef(true);
  const snapshot = useMemo(
    () => forceSnapshot(allFiles, edges),
    [allFiles, edges],
  );
  const graphData = useMemo(
    () => visibleGraph(snapshot, files),
    [snapshot, files, layoutVersion],
  );
  const modules = useMemo(() => {
    const counts = new Map<string, { color: string; count: number }>();
    for (const node of graphData.nodes) {
      const entry = counts.get(node.module) ?? { color: node.color, count: 0 };
      entry.count++;
      counts.set(node.module, entry);
    }
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  }, [graphData]);
  const moduleFocus = modules.some(([module]) => module === focusedModule)
    ? focusedModule
    : null;
  const visiblePaths = useMemo(
    () => new Set(graphData.nodes.map((node) => node.id)),
    [graphData],
  );
  const activeHover = visiblePaths.has(hovered) ? hovered : "";
  const prominent = useMemo(() => {
    const rankingMetric = metric === "uniform" ? "incoming" : metric;
    return new Set(
      [...graphData.nodes]
        .filter((node) => importance(node, rankingMetric) > 0)
        .sort(
          (a, b) =>
            importance(b, rankingMetric) - importance(a, rankingMetric) ||
            a.id.localeCompare(b.id),
        )
        .slice(
          0,
          Math.min(60, Math.max(16, Math.ceil(graphData.nodes.length * 0.45))),
        )
        .map((node) => node.id),
    );
  }, [graphData, metric]);
  const highlights = useMemo(
    () => graphHighlights(mode, selected, impact, cyclePath),
    [mode, selected, impact, cyclePath],
  );
  const hoverNeighbors = snapshot.neighbors.get(activeHover);
  const fit = useCallback(() => {
    if (graphData.nodes.length) graph.current?.zoomToFit(350, 65);
  }, [graphData]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize((previous) =>
        previous.width === Math.round(width) &&
        previous.height === Math.round(height)
          ? previous
          : { width: Math.round(width), height: Math.round(height) },
      );
    };
    measure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    fitPending.current = true;
  }, [graphData, layoutVersion]);

  // The renderer owns and stops the simulation. These forces are compatible with its 2D engine.
  useEffect(() => {
    const instance = graph.current;
    if (!instance) return;
    instance.d3Force(
      "charge",
      forceManyBody<ForceNode>()
        .strength((node) => -30 - nodeRadius(node, metric) * 2.5)
        .distanceMin(10)
        .distanceMax(450),
    );
    instance.d3Force(
      "collision",
      forceCollide<ForceNode>(
        (node) => nodeRadius(node, metric) + 3,
      ).iterations(2),
    );
    const link = instance.d3Force("link");
    link?.distance((edge: ForceLink) => {
      const source = snapshot.nodes.get(edge.from)!;
      const target = snapshot.nodes.get(edge.to)!;
      return (
        nodeRadius(source, metric) +
        nodeRadius(target, metric) +
        (source.module === target.module ? 22 : 38)
      );
    });
    link?.strength((edge: ForceLink) =>
      snapshot.nodes.get(edge.from)?.module ===
      snapshot.nodes.get(edge.to)?.module
        ? 0.55
        : 0.32,
    );
    const anchors = new Map(
      modules.map(([module], index) => {
        const angle = (index * 2 * Math.PI) / modules.length;
        const radius =
          modules.length === 1
            ? 0
            : Math.max(32, Math.sqrt(graphData.nodes.length) * 8);
        return [
          module,
          { x: radius * Math.cos(angle), y: radius * Math.sin(angle) },
        ];
      }),
    );
    instance.d3Force(
      "folderX",
      clustering
        ? forceX<ForceNode>(
            (node) => anchors.get(node.module)?.x ?? 0,
          ).strength(0.028)
        : forceX<ForceNode>(0).strength(0.025),
    );
    instance.d3Force(
      "folderY",
      clustering
        ? forceY<ForceNode>(
            (node) => anchors.get(node.module)?.y ?? 0,
          ).strength(0.028)
        : forceY<ForceNode>(0).strength(0.025),
    );
    instance.d3ReheatSimulation();
  }, [snapshot, graphData, modules, metric, clustering, layoutVersion]);

  useEffect(() => {
    const onFullscreenChange = () =>
      setFullscreen(document.fullscreenElement === container.current);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  async function toggleFullscreen() {
    if (fullscreen) {
      if (document.fullscreenElement === container.current)
        await document.exitFullscreen();
      setFullscreen(false);
      return;
    }
    try {
      await container.current?.requestFullscreen?.();
    } catch {
      /* Use the in-page fullscreen fallback. */
    }
    setFullscreen(true);
  }

  function opacity(node: ForceNode) {
    if (activeHover && activeHover !== node.id && !hoverNeighbors?.has(node.id))
      return 0.32;
    if (
      moduleFocus !== null &&
      node.module !== moduleFocus &&
      node.id !== activeHover
    )
      return 0.4;
    return highlights.nodeRelevant(node.id) ||
      node.id === activeHover ||
      node.id === selected
      ? 1
      : 0.78;
  }

  function drawNode(
    node: ForceNode,
    ctx: CanvasRenderingContext2D,
    scale: number,
  ) {
    if (node.x === undefined || node.y === undefined) return;
    const radius = nodeRadius(node, metric);
    const role = highlights.nodeRole(node.id);
    const alpha = opacity(node);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = node.color;
    ctx.fill();
    ctx.strokeStyle = "#071019";
    ctx.lineWidth = 0.6 / scale;
    ctx.stroke();
    if (role !== "normal" || node.id === activeHover) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 2 / scale, 0, Math.PI * 2);
      ctx.strokeStyle = rings[role] || "#f4eadb";
      ctx.lineWidth = 2 / scale;
      if (role === "transitive") ctx.setLineDash([4 / scale, 3 / scale]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (
      allLabels ||
      node.id === selected ||
      node.id === activeHover ||
      (alpha >= 0.7 && prominent.has(node.id))
    ) {
      ctx.font = `${Math.max(8, Math.min(13, 10 * Math.sqrt(scale))) / scale}px Inter, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3 / scale;
      ctx.strokeStyle = "#05090e";
      ctx.fillStyle = "#dce5ee";
      const label = node.id.split("/").at(-1) ?? node.id;
      const labelX = node.x + radius + 5 / scale;
      ctx.strokeText(label, labelX, node.y);
      ctx.fillText(label, labelX, node.y);
    }
    ctx.restore();
  }

  const incident = (link: ForceLink) =>
    !!activeHover && (link.from === activeHover || link.to === activeHover);
  const linkColor = (link: ForceLink) => {
    if (highlights.edgeHighlighted(link))
      return activeHover && !incident(link) ? "#ffc781b8" : "#ffc781";
    if (incident(link)) return "#d1e4fa";
    const color = snapshot.nodes.get(link.from)?.color ?? "#8398b0";
    if (
      activeHover ||
      (moduleFocus !== null &&
        snapshot.nodes.get(link.from)?.module !== moduleFocus &&
        snapshot.nodes.get(link.to)?.module !== moduleFocus)
    )
      return `${color}50`;
    return `${color}${highlights.dim ? "90" : "c0"}`;
  };
  const hoverNode = snapshot.nodes.get(activeHover);

  return (
    <div
      ref={container}
      className={`graph force-graph${fullscreen ? " force-fullscreen" : ""}`}
    >
      <ForceGraph<ForceNode, ForceLink>
        key={layoutVersion}
        ref={graph}
        graphData={graphData}
        width={Math.max(1, size.width)}
        height={Math.max(1, size.height)}
        backgroundColor="#05090e"
        nodeRelSize={1}
        nodeVal={(node) => nodeRadius(node, metric) ** 2}
        nodeLabel=""
        nodeCanvasObject={drawNode}
        nodePointerAreaPaint={(node, color, ctx) => {
          if (node.x === undefined || node.y === undefined) return;
          ctx.beginPath();
          ctx.arc(node.x, node.y, nodeRadius(node, metric) + 2, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        }}
        linkColor={linkColor}
        linkWidth={(link) =>
          highlights.edgeHighlighted(link) || incident(link) ? 2 : 1.1
        }
        linkDirectionalArrowLength={(link) =>
          highlights.edgeHighlighted(link) || incident(link) ? 5.5 : 3.5
        }
        linkDirectionalArrowRelPos={1}
        linkCurvature={(link) =>
          link.from === link.to ? 0.65 : link.reciprocal ? 0.16 : 0
        }
        d3AlphaMin={0.015}
        d3AlphaDecay={0.035}
        d3VelocityDecay={0.35}
        cooldownTicks={200}
        cooldownTime={8000}
        minZoom={0.025}
        maxZoom={6}
        autoPauseRedraw
        onEngineStop={() => {
          if (fitPending.current) {
            fitPending.current = false;
            fit();
          }
        }}
        onNodeHover={(node) => setHovered(node?.id ?? "")}
        onNodeClick={(node) => onSelect(node.id)}
      />
      <div className="force-controls">
        <label>
          Node size{" "}
          <select
            aria-label="Node size metric"
            value={metric}
            onChange={(event) => setMetric(event.target.value as SizeMetric)}
          >
            {Object.entries(metricLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={allLabels}
            onChange={(event) => setAllLabels(event.target.checked)}
          />{" "}
          All labels
        </label>
        <label>
          <input
            type="checkbox"
            checked={clustering}
            onChange={(event) => setClustering(event.target.checked)}
          />{" "}
          Folder clustering
        </label>
      </div>
      <div className="force-navigation" aria-label="Graph viewport controls">
        <button
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => {
            const instance = graph.current;
            if (instance)
              instance.zoom(Math.min(6, instance.zoom() * 1.3), 200);
          }}
        >
          <Plus size={16} />
        </button>
        <button
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => {
            const instance = graph.current;
            if (instance)
              instance.zoom(Math.max(0.025, instance.zoom() / 1.3), 200);
          }}
        >
          <Minus size={16} />
        </button>
        <button aria-label="Fit graph" title="Fit graph" onClick={fit}>
          <Scan size={16} />
        </button>
        <button
          aria-label="Reset layout"
          title="Reset layout"
          onClick={() => setLayoutVersion((version) => version + 1)}
        >
          <RotateCcw size={16} />
        </button>
        <button
          aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen graph"}
          title={fullscreen ? "Exit fullscreen" : "Fullscreen graph"}
          onClick={() => void toggleFullscreen()}
        >
          {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>
      </div>
      <div className="force-modules">
        <button
          className="force-module-heading"
          aria-expanded={legendOpen}
          onClick={() => setLegendOpen(!legendOpen)}
        >
          Folders{" "}
          <small>
            {modules.length} {legendOpen ? "−" : "+"}
          </small>
        </button>
        {legendOpen && (
          <div className="force-module-list">
            {modules.map(([module, { color, count }]) => (
              <button
                key={module}
                aria-pressed={moduleFocus === module}
                title={module}
                onClick={() =>
                  setFocusedModule(moduleFocus === module ? null : module)
                }
              >
                <i style={{ background: color }} />
                <span>{module === "." ? "Repository root" : module}</span>
                <small>{count}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      {!graphData.nodes.length && (
        <div className="force-empty">No files match the current filters.</div>
      )}
      {hoverNode && (
        <div className="force-tooltip" role="tooltip">
          <strong>{hoverNode.id}</strong>
          <small>
            Folder:{" "}
            {hoverNode.module === "." ? "Repository root" : hoverNode.module}
          </small>
          <span>
            {hoverNode.incoming} incoming · {hoverNode.outgoing} outgoing
          </span>
        </div>
      )}
      <div className="force-legend">
        <span>
          {graphData.nodes.length} files · {graphData.links.length} imports
        </span>
        <span>
          Size: {metricLabels[metric]}
          {metric !== "uniform" && " (structural importance)"}
        </span>
        <span>
          <i className="force-selected" /> Selected
        </span>
        {mode === "impact" && (
          <>
            <span>
              <i className="force-direct" /> Direct
            </span>
            <span>
              <i className="force-transitive" /> Transitive
            </span>
          </>
        )}
        {mode === "cycle" && (
          <span>
            <i className="force-direct" /> Cycle
          </span>
        )}
        <span>→ Imports</span>
      </div>
    </div>
  );
}
