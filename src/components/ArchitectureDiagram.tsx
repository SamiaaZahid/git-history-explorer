"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { GlassPanel } from "@/components/GlassPanel";
import type { BrokenModuleEdge, Dependency, Module } from "@/lib/types";

interface ArchitectureDiagramProps {
  repoId: string;
  modules: Module[];
  dependencies: Dependency[];
  brokenEdges: BrokenModuleEdge[];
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

const NODE_WIDTH = 176;
const NODE_HEIGHT = 64;

/**
 * Interactive SVG boxes-and-lines architecture & dependency diagram
 * grouped by architectural tier, with broken imports highlighted in amber/red.
 */
export function ArchitectureDiagram({
  repoId,
  modules,
  dependencies,
  brokenEdges,
}: ArchitectureDiagramProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { nodes, edges, brokenBySource, svgWidth, svgHeight } = useMemo(() => {
    // Keep diagram crisp by selecting up to 12 most significant modules (4 per tier max).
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
    const maxRows = Math.max(
      1,
      ...activeLayers.map((l) => byLayer[l].length)
    );
    const hasBrokenColumn = brokenEdges.length > 0;
    const totalColumns = activeLayers.length + (hasBrokenColumn ? 1 : 0);

    const colGap = 240;
    const rowGap = 92;
    const padX = 32;
    const padY = 56;

    const width = Math.max(760, padX * 2 + totalColumns * NODE_WIDTH + Math.max(0, totalColumns - 1) * (colGap - NODE_WIDTH));
    const height = Math.max(260, padY + maxRows * rowGap + 24);

    const positioned: PositionedNode[] = [];
    const nodeById = new Map<string, PositionedNode>();

    activeLayers.forEach((layer, colIdx) => {
      const list = byLayer[layer];
      const totalColHeight = list.length * NODE_HEIGHT + (list.length - 1) * (rowGap - NODE_HEIGHT);
      const startY = padY + (maxRows * rowGap - (rowGap - NODE_HEIGHT) - totalColHeight) / 2;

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

    const visibleEdges = dependencies.filter(
      (d) => nodeById.has(d.sourceId) && nodeById.has(d.targetId)
    );

    return {
      nodes: positioned,
      edges: visibleEdges,
      brokenBySource: brokenMap,
      svgWidth: width,
      svgHeight: height,
      activeLayers,
      hasBrokenColumn,
    };
  }, [modules, dependencies, brokenEdges]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    for (const n of nodes) map.set(n.module.id, n);
    return map;
  }, [nodes]);

  const selectedNode = selectedId ? nodeMap.get(selectedId) ?? null : null;
  const activeLayers = useMemo(
    () =>
      LAYER_ORDER.filter((layer) =>
        nodes.some((n) => n.module.layer === layer)
      ),
    [nodes]
  );

  const missingNodeX = useMemo(() => {
    if (nodes.length === 0) return 540;
    return Math.max(...nodes.map((n) => n.x)) + 240;
  }, [nodes]);
  const missingNodeY = svgHeight / 2 - NODE_HEIGHT / 2;

  return (
    <GlassPanel className="p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono text-mono-sm text-secondary uppercase tracking-wider">
            Architecture &amp; Dependency Diagram
          </span>
          <h2 className="font-title text-title-lg text-on-surface mt-0.5">
            Module Connections &amp; Directory Flow
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-label-sm font-mono">
          <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
            <span className="w-2.5 h-2.5 rounded-full bg-electric-violet" />
            Internal Import
          </span>
          {brokenEdges.length > 0 && (
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              Broken / Missing Import ({brokenEdges.length})
            </span>
          )}
          <Link
            href={`/modules?id=${encodeURIComponent(repoId)}`}
            className="px-3 py-1.5 rounded-md bg-white/[0.06] border border-white/[0.12] hover:border-secondary/60 text-on-surface transition-colors"
          >
            Open Full 2D/3D Map →
          </Link>
        </div>
      </div>

      {nodes.length === 0 ? (
        <div className="py-10 text-center font-body text-body-sm text-on-surface-variant">
          No internal modules detected on the default branch.
        </div>
      ) : (
        <div className="w-full overflow-x-auto rounded-lg bg-[#07080F]/70 border border-white/[0.06] p-3">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full min-w-[680px] h-auto select-none"
            role="img"
            aria-label="Repository architecture and dependency diagram"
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
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#8B5CF6" fillOpacity="0.8" />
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
            </defs>

            {/* Layer column headers */}
            {activeLayers.map((layer, idx) => (
              <text
                key={layer}
                x={32 + idx * 240 + NODE_WIDTH / 2}
                y={26}
                textAnchor="middle"
                fill="#94A3B8"
                fontSize="11"
                fontFamily="monospace"
              >
                {LAYER_LABELS[layer].toUpperCase()}
              </text>
            ))}
            {brokenEdges.length > 0 && (
              <text
                x={missingNodeX + NODE_WIDTH / 2}
                y={26}
                textAnchor="middle"
                fill="#FBBF24"
                fontSize="11"
                fontFamily="monospace"
              >
                UNRESOLVED TARGETS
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

              return (
                <path
                  key={edge.id}
                  d={`M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={isHighlighted ? "#8B5CF6" : "#475569"}
                  strokeOpacity={isHighlighted ? 0.72 : 0.2}
                  strokeWidth={Math.min(3.5, 1.4 + edge.importCount * 0.3)}
                  markerEnd="url(#arch-arrow)"
                />
              );
            })}

            {/* Broken import lines highlighted in amber/red */}
            {brokenEdges.length > 0 &&
              Array.from(brokenBySource.entries()).map(([sourceId, list]) => {
                const src = nodeMap.get(sourceId);
                if (!src) return null;
                const x1 = src.x + src.width;
                const y1 = src.y + src.height / 2;
                const x2 = missingNodeX;
                const y2 = missingNodeY + NODE_HEIGHT / 2;
                const cx = (x1 + x2) / 2;

                return (
                  <path
                    key={`broken-${sourceId}-${list.length}`}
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
                  : "rgba(255,255,255,0.16)";

              return (
                <g
                  key={node.module.id}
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
                        ? "rgba(139, 92, 246, 0.22)"
                        : "rgba(255, 255, 255, 0.04)"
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
                    {node.module.name.length > 20
                      ? `${node.module.name.slice(0, 19)}…`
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

            {/* Unresolved / Missing target box when broken imports exist */}
            {brokenEdges.length > 0 && (
              <g transform={`translate(${missingNodeX}, ${missingNodeY})`}>
                <rect
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx="10"
                  fill="rgba(239, 68, 68, 0.12)"
                  stroke="#EF4444"
                  strokeWidth="1.6"
                  strokeDasharray="4 3"
                />
                <text
                  x="12"
                  y="25"
                  fill="#FCA5A5"
                  fontSize="12"
                  fontWeight="600"
                  fontFamily="sans-serif"
                >
                  Missing / Broken
                </text>
                <text
                  x="12"
                  y="44"
                  fill="#FBBF24"
                  fontSize="10.5"
                  fontFamily="monospace"
                >
                  {brokenEdges.length} unresolved target(s)
                </text>
              </g>
            )}
          </svg>
        </div>
      )}

      {/* Selected module or broken-edge detail strip */}
      {selectedNode ? (
        <div className="p-3 rounded-lg bg-surface-container border border-outline-variant flex flex-wrap items-center justify-between gap-2 text-body-sm">
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-secondary font-medium">
              {selectedNode.module.path}
            </span>
            <span className="text-on-surface-variant">
              {selectedNode.module.fileCount} files •{" "}
              {selectedNode.module.linesOfCode.toLocaleString()} lines •{" "}
              {selectedNode.module.commitCount} commits
            </span>
          </div>
          {brokenBySource.get(selectedNode.module.id)?.length ? (
            <span className="px-2.5 py-1 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-mono-sm">
              {brokenBySource.get(selectedNode.module.id)?.length} broken import(s)
            </span>
          ) : null}
        </div>
      ) : (
        <p className="font-body text-body-sm text-on-surface-variant">
          Click any module box to highlight its connections.{" "}
          {modules.length > 12
            ? `Showing top 12 of ${modules.length} modules.`
            : `Showing all ${modules.length} detected modules.`}
        </p>
      )}
    </GlassPanel>
  );
}
