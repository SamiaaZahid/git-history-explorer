"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Dependency, Module } from "@/lib/types";

const ForceGraph3D = dynamic(() => import("react-force-graph-3d"), {
  ssr: false,
});

interface ModuleGraph3DProps {
  modules: Module[];
  dependencies: Dependency[];
  selectedId: string;
  onSelectModule: (id: string) => void;
  animationsEnabled: boolean;
}

interface GraphNode {
  id: string;
  name: string;
  module: Module;
  needsCount: number;
  reliedByCount: number;
  val: number;
}

interface GraphLink {
  source: string;
  target: string;
  importCount: number;
}

/**
 * Interactive animated 3D Module Dependency Map powered by react-force-graph-3d.
 * Violet links = "Needs" from selected node; Cyan links = "Files that rely on this".
 */
export function ModuleGraph3D({
  modules,
  dependencies,
  selectedId,
  onSelectModule,
  animationsEnabled,
}: ModuleGraph3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<{ zoomToFit?: (ms?: number, pad?: number) => void } | null>(
    null
  );
  const [size, setSize] = useState({ width: 720, height: 540 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      setSize({
        width: Math.max(320, el.clientWidth),
        height: Math.max(460, el.clientHeight),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const activeFocusId = hoveredId ?? selectedId;

  const { needsSet, reliedBySet } = useMemo(() => {
    const needs = new Set<string>();
    const reliedBy = new Set<string>();
    for (const d of dependencies) {
      if (d.sourceId === activeFocusId) needs.add(d.targetId);
      if (d.targetId === activeFocusId) reliedBy.add(d.sourceId);
    }
    return { needsSet: needs, reliedBySet: reliedBy };
  }, [dependencies, activeFocusId]);

  const graphData = useMemo(() => {
    const nodes: GraphNode[] = modules.map((m) => {
      const needsCount = dependencies.filter((d) => d.sourceId === m.id).length;
      const reliedByCount = dependencies.filter((d) => d.targetId === m.id).length;
      return {
        id: m.id,
        name: m.name,
        module: m,
        needsCount,
        reliedByCount,
        val: Math.max(2, Math.min(10, Math.sqrt(Math.max(1, m.fileCount)) * 2)),
      };
    });

    const links: GraphLink[] = dependencies.map((d) => ({
      source: d.sourceId,
      target: d.targetId,
      importCount: d.importCount,
    }));

    return { nodes, links };
  }, [modules, dependencies]);

  const hoveredNode = useMemo(
    () => graphData.nodes.find((n) => n.id === hoveredId) ?? null,
    [graphData.nodes, hoveredId]
  );

  const showParticles = animationsEnabled && tabVisible;

  return (
    <div ref={containerRef} className="relative w-full h-full min-h-[540px]">
      <ForceGraph3D
        ref={fgRef as never}
        width={size.width}
        height={size.height}
        graphData={graphData}
        backgroundColor="rgba(10,10,15,0)"
        showNavInfo={false}
        nodeLabel=""
        nodeRelSize={5}
        nodeColor={(node) => {
          const n = node as GraphNode;
          if (n.id === selectedId || n.id === hoveredId) return "#F4F4F8";
          if (needsSet.has(n.id)) return "#8B5CF6";
          if (reliedBySet.has(n.id)) return "#22D3EE";
          return "#6D5CAE";
        }}
        nodeOpacity={0.95}
        linkColor={(link) => {
          const l = link as unknown as {
            source: string | GraphNode;
            target: string | GraphNode;
          };
          const sId = typeof l.source === "string" ? l.source : l.source.id;
          const tId = typeof l.target === "string" ? l.target : l.target.id;
          if (sId === activeFocusId) return "#8B5CF6"; // Needs
          if (tId === activeFocusId) return "#22D3EE"; // Relies on this
          return "rgba(139,92,246,0.25)";
        }}
        linkWidth={(link) => {
          const l = link as unknown as {
            source: string | GraphNode;
            target: string | GraphNode;
          };
          const sId = typeof l.source === "string" ? l.source : l.source.id;
          const tId = typeof l.target === "string" ? l.target : l.target.id;
          return sId === activeFocusId || tId === activeFocusId ? 2.2 : 0.9;
        }}
        linkDirectionalArrowLength={4.5}
        linkDirectionalArrowRelPos={0.92}
        linkDirectionalParticles={showParticles ? 2 : 0}
        linkDirectionalParticleSpeed={0.005}
        linkDirectionalParticleWidth={2}
        enableNodeDrag={true}
        onNodeHover={(node) => {
          setHoveredId(node ? (node as GraphNode).id : null);
        }}
        onNodeClick={(node) => {
          if (node) onSelectModule((node as GraphNode).id);
        }}
        cooldownTicks={animationsEnabled ? 100 : 0}
      />

      {/* Reset View button */}
      <button
        type="button"
        onClick={() => fgRef.current?.zoomToFit?.(450, 40)}
        className="absolute top-3 right-3 px-3 py-1.5 rounded-md bg-surface-container/90 border border-outline-variant hover:border-secondary font-mono text-mono-sm text-on-surface backdrop-blur-md"
      >
        Reset view
      </button>

      {/* Plain-English Glass Hover Pop-up */}
      {hoveredNode && (
        <div className="pointer-events-none absolute bottom-4 left-4 max-w-xs p-3.5 rounded-lg bg-surface-container-high/90 border border-electric-violet/50 backdrop-blur-md shadow-xl flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-mono-md text-on-surface font-medium truncate">
              {hoveredNode.name}
            </span>
            <span className="font-mono text-mono-sm text-secondary shrink-0">
              {hoveredNode.module.language}
            </span>
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">
            {hoveredNode.module.fileCount} files • Needs{" "}
            <strong className="text-electric-violet">{hoveredNode.needsCount}</strong>{" "}
            • Relied on by{" "}
            <strong className="text-secondary">{hoveredNode.reliedByCount}</strong>
          </p>
        </div>
      )}
    </div>
  );
}
