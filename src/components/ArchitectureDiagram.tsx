"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { GlassPanel } from "@/components/GlassPanel";
import type {
  BrokenModuleEdge,
  Dependency,
  MissingFileItem,
  Module,
} from "@/lib/types";

interface ArchitectureDiagramProps {
  repoId: string;
  modules: Module[];
  dependencies: Dependency[];
  brokenEdges: BrokenModuleEdge[];
  deletedFiles?: MissingFileItem[];
}

interface PositionedNode {
  module: Module;
  x: number;
  y: number;
  width: number;
  height: number;
  hasBroken: boolean;
}

const LAYER_ORDER: Array<Module["layer"]> = ["entry", "core", "infra"];
const LAYER_LABELS: Record<Module["layer"], string> = {
  entry: "Entry & UI",
  core: "Core Logic",
  infra: "Infra & Data",
};

const NODE_WIDTH = 184;
const NODE_HEIGHT = 64;

/**
 * Interactive SVG boxes-and-lines architecture & dependency flow diagram
 * with pan/zoom controls, SVG export, and amber/dashed broken-import highlights.
 */
export function ArchitectureDiagram({
  repoId,
  modules,
  dependencies,
  brokenEdges,
  deletedFiles = [],
}: ArchitectureDiagramProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null
  );

  const {
    nodes,
    edges,
    brokenBySource,
    svgWidth,
    svgHeight,
    brokenNodes,
    columnHeaders,
  } = useMemo(() => {
      const sorted = [...modules].sort(
        (a, b) => b.fileCount + b.commitCount - (a.fileCount + a.commitCount)
      );
      const byLayer: Record<Module["layer"], Module[]> = {
        entry: [],
        core: [],
        infra: [],
      };
      for (const mod of sorted) {
        if (byLayer[mod.layer].length < 4) {
          byLayer[mod.layer].push(mod);
        }
      }

      const brokenMap = new Map<string, BrokenModuleEdge[]>();
      for (const edge of brokenEdges) {
        const list = brokenMap.get(edge.sourceId) ?? [];
        list.push(edge);
        brokenMap.set(edge.sourceId, list);
      }

      const activeLayers = LAYER_ORDER.filter((l) => byLayer[l].length > 0);

      // If all detected modules fall into a single layer, distribute them across
      // 3 flow columns based on dependency direction (callers -> core -> targets)
      // so the diagram always renders an interconnected left-to-right flow.
      let columnGroups: Array<{ label: string; items: Module[] }> = [];
      if (activeLayers.length >= 2) {
        columnGroups = activeLayers.map((l) => ({
          label: LAYER_LABELS[l].toUpperCase(),
          items: byLayer[l],
        }));
      } else {
        const flat = sorted.slice(0, 12);
        const outDegree = new Map<string, number>();
        const inDegree = new Map<string, number>();
        for (const dep of dependencies) {
          outDegree.set(dep.sourceId, (outDegree.get(dep.sourceId) ?? 0) + 1);
          inDegree.set(dep.targetId, (inDegree.get(dep.targetId) ?? 0) + 1);
        }
        const col0: Module[] = [];
        const col1: Module[] = [];
        const col2: Module[] = [];
        flat.forEach((mod, idx) => {
          const outC = outDegree.get(mod.id) ?? 0;
          const inC = inDegree.get(mod.id) ?? 0;
          if (outC > inC && col0.length < 4) {
            col0.push(mod);
          } else if (inC > outC && col2.length < 4) {
            col2.push(mod);
          } else if (col1.length < 4) {
            col1.push(mod);
          } else if (idx % 2 === 0 && col0.length < 4) {
            col0.push(mod);
          } else if (col2.length < 4) {
            col2.push(mod);
          }
        });
        columnGroups = [
          { label: "ENTRY & CALLERS", items: col0 },
          { label: "CORE MODULES", items: col1 },
          { label: "SHARED & INFRA", items: col2 },
        ].filter((g) => g.items.length > 0);
      }

      const visibleBroken = brokenEdges.slice(0, 4);
      const maxRows = Math.max(
        1,
        visibleBroken.length,
        ...columnGroups.map((g) => g.items.length)
      );
      const hasBrokenColumn = visibleBroken.length > 0;
      const totalColumns = columnGroups.length + (hasBrokenColumn ? 1 : 0);

      const colGap = 248;
      const rowGap = 92;
      const padX = 32;
      const padY = 56;

      const width = Math.max(
        780,
        padX * 2 +
          totalColumns * NODE_WIDTH +
          Math.max(0, totalColumns - 1) * (colGap - NODE_WIDTH)
      );
      const height = Math.max(270, padY + maxRows * rowGap + 24);

      const positioned: PositionedNode[] = [];
      const nodeById = new Map<string, PositionedNode>();

      columnGroups.forEach((group, colIdx) => {
        const list = group.items;
        const totalColHeight =
          list.length * NODE_HEIGHT + (list.length - 1) * (rowGap - NODE_HEIGHT);
        const startY =
          padY + (maxRows * rowGap - (rowGap - NODE_HEIGHT) - totalColHeight) / 2;

        list.forEach((mod, rowIdx) => {
          const node: PositionedNode = {
            module: mod,
            x: padX + colIdx * colGap,
            y: startY + rowIdx * rowGap,
            width: NODE_WIDTH,
            height: NODE_HEIGHT,
            hasBroken: brokenMap.has(mod.id),
          };
          positioned.push(node);
          nodeById.set(mod.id, node);
        });
      });

      const brokenColX = padX + columnGroups.length * colGap;
      const brokenColTotalHeight =
        visibleBroken.length * NODE_HEIGHT +
        Math.max(0, visibleBroken.length - 1) * (rowGap - NODE_HEIGHT);
      const brokenStartY =
        padY +
        (maxRows * rowGap - (rowGap - NODE_HEIGHT) - brokenColTotalHeight) / 2;

      const positionedBroken = visibleBroken.map((edge, idx) => ({
        edge,
        x: brokenColX,
        y: brokenStartY + idx * rowGap,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      }));

      const visibleEdges = dependencies.filter(
        (d) => nodeById.has(d.sourceId) && nodeById.has(d.targetId)
      );

      return {
        nodes: positioned,
        edges: visibleEdges,
        brokenBySource: brokenMap,
        svgWidth: width,
        svgHeight: height,
        brokenNodes: positionedBroken,
        columnHeaders: columnGroups.map((g, idx) => ({
          label: g.label,
          x: padX + idx * colGap,
        })),
      };
    }, [modules, dependencies, brokenEdges]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    for (const n of nodes) map.set(n.module.id, n);
    return map;
  }, [nodes]);

  const selectedNode = selectedId ? nodeMap.get(selectedId) ?? null : null;

  const handleZoomIn = () => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))));
  const handleFit = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleExportSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const cloned = svg.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    cloned.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
    cloned.setAttribute("viewBox", `0 0 ${svgWidth} ${svgHeight}`);
    cloned.setAttribute("width", String(svgWidth * 2));
    cloned.setAttribute("height", String(svgHeight * 2));
    cloned.setAttribute("style", "background: transparent;");

    const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
    styleEl.textContent =
      "text { font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif; }";
    cloned.insertBefore(styleEl, cloned.firstChild);

    const serializer = new XMLSerializer();
    const source = `<?xml version="1.0" encoding="UTF-8"?>\n${serializer.serializeToString(cloned)}`;
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${repoId}-architecture.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <GlassPanel className="p-5 flex flex-col gap-4">
      {/* Header & Top-Right Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-primary-container/60 border border-electric-violet/40 flex items-center justify-center text-secondary">
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              hub
            </span>
          </span>
          <div>
            <h2 className="font-title text-title-lg text-on-surface">
              Architecture &amp; Dependency Flow (Interactive)
            </h2>
            <p className="font-mono text-mono-sm text-on-surface-variant">
              Module connections and unresolved import paths from real AST &amp; Git trees
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-mono-sm">
          <button
            type="button"
            onClick={handleZoomIn}
            className="px-2.5 py-1 rounded bg-white/[0.05] border border-white/[0.12] hover:border-secondary/60 text-on-surface transition-colors"
          >
            Zoom In
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            className="px-2.5 py-1 rounded bg-white/[0.05] border border-white/[0.12] hover:border-secondary/60 text-on-surface transition-colors"
          >
            Zoom Out
          </button>
          <button
            type="button"
            onClick={handleFit}
            className="px-2.5 py-1 rounded bg-white/[0.05] border border-white/[0.12] hover:border-secondary/60 text-on-surface transition-colors"
          >
            Fit to Screen
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className="px-2.5 py-1 rounded bg-white/[0.05] border border-white/[0.12] hover:border-electric-violet text-on-surface transition-colors"
          >
            Export SVG
          </button>
          <span className="px-2.5 py-1 rounded bg-secondary/15 border border-secondary/40 text-secondary">
            Deterministic View
          </span>
        </div>
      </div>

      {nodes.length === 0 ? (
        <div className="py-10 text-center font-body text-body-sm text-on-surface-variant">
          No internal modules detected on the default branch.
        </div>
      ) : (
        <div
          className={`w-full overflow-hidden rounded-lg bg-[#07080F]/75 border border-white/[0.08] p-3 ${
            dragging ? "cursor-grabbing" : "cursor-grab"
          }`}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("[data-node-box]")) return;
            setDragging(true);
            dragStartRef.current = {
              x: e.clientX,
              y: e.clientY,
              panX: pan.x,
              panY: pan.y,
            };
          }}
          onPointerMove={(e) => {
            if (!dragging || !dragStartRef.current) return;
            setPan({
              x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
              y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
            });
          }}
          onPointerUp={() => {
            setDragging(false);
            dragStartRef.current = null;
          }}
          onPointerLeave={() => {
            setDragging(false);
            dragStartRef.current = null;
          }}
        >
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "center center",
              transition: dragging ? "none" : "transform 160ms ease-out",
            }}
          >
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full min-w-[700px] h-auto select-none"
              role="img"
              aria-label="Architecture and Dependency Flow"
            >
              <defs>
                <marker
                  id="arch-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#8B5CF6" fillOpacity="0.85" />
                </marker>
                <marker
                  id="arch-arrow-broken"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#F59E0B" />
                </marker>
                <linearGradient id="node-card-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="rgba(255,255,255,0.08)" />
                  <stop offset="100%" stopColor="rgba(139,92,246,0.08)" />
                </linearGradient>
                <linearGradient id="node-card-selected" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="rgba(139,92,246,0.32)" />
                  <stop offset="100%" stopColor="rgba(34,211,238,0.18)" />
                </linearGradient>
                <linearGradient id="node-card-broken" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="rgba(245,158,11,0.18)" />
                  <stop offset="100%" stopColor="rgba(239,68,68,0.12)" />
                </linearGradient>
              </defs>

              {/* Subgraph tier containers & headers */}
              {columnHeaders.map((col) => (
                <g key={col.label}>
                  <rect
                    x={col.x - 10}
                    y={10}
                    width={NODE_WIDTH + 20}
                    height={svgHeight - 20}
                    rx="12"
                    fill="rgba(255, 255, 255, 0.015)"
                    stroke="rgba(255, 255, 255, 0.06)"
                    strokeWidth="1"
                  />
                  <text
                    x={col.x + NODE_WIDTH / 2}
                    y={28}
                    textAnchor="middle"
                    fill="#94A3B8"
                    fontSize="11"
                    fontFamily="monospace"
                  >
                    {col.label}
                  </text>
                </g>
              ))}
              {brokenNodes.length > 0 && (
                <text
                  x={brokenNodes[0].x + NODE_WIDTH / 2}
                  y={26}
                  textAnchor="middle"
                  fill="#FBBF24"
                  fontSize="11"
                  fontFamily="monospace"
                >
                  BROKEN / UNRESOLVED IMPORTS
                </text>
              )}

              {/* Valid module-to-module dependency lines */}
              {edges.map((edge) => {
                const src = nodeMap.get(edge.sourceId);
                const tgt = nodeMap.get(edge.targetId);
                if (!src || !tgt) return null;

                const isHighlighted =
                  !selectedId ||
                  selectedId === edge.sourceId ||
                  selectedId === edge.targetId;

                const x1 = src.x + src.width;
                const y1 = src.y + src.height / 2;
                const x2 = tgt.x;
                const y2 = tgt.y + tgt.height / 2;
                const sameCol = Math.abs(src.x - tgt.x) < 10;
                const cx1 = sameCol ? x1 + 48 : (x1 + x2) / 2;
                const cx2 = sameCol ? x2 - 48 : (x1 + x2) / 2;

                const midX = (x1 + x2) / 2;
                const midY = (y1 + y2) / 2;

                return (
                  <g key={edge.id}>
                    <path
                      d={`M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={isHighlighted ? "#8B5CF6" : "#475569"}
                      strokeOpacity={isHighlighted ? 0.8 : 0.22}
                      strokeWidth={Math.min(3.5, 1.5 + edge.importCount * 0.3)}
                      markerEnd="url(#arch-arrow)"
                    />
                    {isHighlighted && (
                      <g transform={`translate(${midX}, ${midY})`}>
                        <rect
                          x="-24"
                          y="-9"
                          width="48"
                          height="16"
                          rx="4"
                          fill="#0D1020"
                          fillOpacity="0.9"
                          stroke="#8B5CF6"
                          strokeOpacity="0.45"
                          strokeWidth="0.8"
                        />
                        <text
                          x="0"
                          y="2"
                          textAnchor="middle"
                          fill="#C4B5FD"
                          fontSize="9"
                          fontFamily="monospace"
                        >
                          {edge.importCount} imp
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Broken import dashed amber lines */}
              {brokenNodes.map((bNode) => {
                const src = nodeMap.get(bNode.edge.sourceId);
                if (!src) return null;
                const x1 = src.x + src.width;
                const y1 = src.y + src.height / 2;
                const x2 = bNode.x;
                const y2 = bNode.y + bNode.height / 2;
                const cx = (x1 + x2) / 2;

                return (
                  <path
                    key={`broken-line-${bNode.edge.sourceId}-${bNode.edge.specifier}`}
                    d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                    markerEnd="url(#arch-arrow-broken)"
                  />
                );
              })}

              {/* Module boxes */}
              {nodes.map((node) => {
                const isSelected = selectedId === node.module.id;
                const strokeColor = node.hasBroken
                  ? "#F59E0B"
                  : isSelected
                    ? "#22D3EE"
                    : "rgba(255,255,255,0.18)";

                return (
                  <g
                    key={node.module.id}
                    data-node-box="true"
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() =>
                      setSelectedId((prev) =>
                        prev === node.module.id ? null : node.module.id
                      )
                    }
                    className="cursor-pointer"
                  >
                    <rect
                      width={node.width}
                      height={node.height}
                      rx="10"
                      fill={
                        isSelected
                          ? "url(#node-card-selected)"
                          : "url(#node-card-grad)"
                      }
                      stroke={strokeColor}
                      strokeWidth={isSelected || node.hasBroken ? 1.8 : 1}
                    />
                    <text
                      x="12"
                      y="25"
                      fill="#F8FAFC"
                      fontSize="12"
                      fontWeight="600"
                      fontFamily="sans-serif"
                    >
                      {node.module.name.length > 22
                        ? `${node.module.name.slice(0, 21)}…`
                        : node.module.name}
                    </text>
                    <text
                      x="12"
                      y="44"
                      fill="#94A3B8"
                      fontSize="10.5"
                      fontFamily="monospace"
                    >
                      {node.module.fileCount} files • {node.module.language}
                    </text>
                    {node.hasBroken && (
                      <circle cx={node.width - 14} cy="16" r="4.5" fill="#F59E0B" />
                    )}
                  </g>
                );
              })}

              {/* Distinct amber/dashed boxes for broken/unresolved imports */}
              {brokenNodes.map((bNode) => (
                <g
                  key={`broken-box-${bNode.edge.sourceId}-${bNode.edge.specifier}`}
                  transform={`translate(${bNode.x}, ${bNode.y})`}
                >
                  <rect
                    width={bNode.width}
                    height={bNode.height}
                    rx="10"
                    fill="url(#node-card-broken)"
                    stroke="#F59E0B"
                    strokeWidth="1.6"
                    strokeDasharray="5 3"
                  />
                  <text
                    x="12"
                    y="24"
                    fill="#FCD34D"
                    fontSize="11.5"
                    fontWeight="600"
                    fontFamily="sans-serif"
                  >
                    Unresolved Import
                  </text>
                  <text
                    x="12"
                    y="44"
                    fill="#FCA5A5"
                    fontSize="10.5"
                    fontFamily="monospace"
                  >
                    {bNode.edge.specifier.length > 23
                      ? `${bNode.edge.specifier.slice(0, 22)}…`
                      : bNode.edge.specifier}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          {deletedFiles.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 px-1">
              <span className="font-mono text-[11px] text-red-300">
                Deleted from Git ({deletedFiles.length}):
              </span>
              {deletedFiles.slice(0, 4).map((df) => (
                <span
                  key={df.id}
                  className="px-2 py-0.5 rounded border border-dashed border-red-400/50 bg-red-500/10 font-mono text-[11px] text-red-200"
                >
                  {df.path}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer legend & selected module info */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-body-sm">
        {selectedNode ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-secondary font-medium">
              {selectedNode.module.path}
            </span>
            <span className="text-on-surface-variant">
              {selectedNode.module.fileCount} files •{" "}
              {selectedNode.module.linesOfCode.toLocaleString()} lines •{" "}
              {selectedNode.module.commitCount} commits
            </span>
            {brokenBySource.get(selectedNode.module.id)?.length ? (
              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-mono-sm">
                {brokenBySource.get(selectedNode.module.id)?.length} broken import(s)
              </span>
            ) : null}
          </div>
        ) : (
          <p className="font-body text-on-surface-variant">
            Drag to pan, use Zoom controls, or click any module box to inspect connections.
          </p>
        )}

        <Link
          href={`/modules?id=${encodeURIComponent(repoId)}`}
          className="font-label text-label-sm text-secondary hover:underline"
        >
          Open Full 2D/3D Map →
        </Link>
      </div>
    </GlassPanel>
  );
}
