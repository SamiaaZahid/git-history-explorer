"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import * as THREE from "three";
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
  const mountedRef = useRef(false);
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
  const selectedNode = useMemo(
    () => graphData.nodes.find((n) => n.id === selectedId) ?? null,
    [graphData.nodes, selectedId]
  );
  const inspectedNode = hoveredNode ?? selectedNode;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const safeZoomToFit = useCallback((ms = 350, pad = 48) => {
    if (!mountedRef.current || !containerRef.current?.isConnected) return;
    const fg = fgRef.current;
    if (!fg || typeof fg.zoomToFit !== "function") return;
    try {
      fg.zoomToFit(ms, pad);
    } catch {
      // Ignore unmount or unready Three/Tween race during navigation.
    }
  }, []);

  useEffect(() => {
    if (graphData.nodes.length === 0) return;
    const t1 = setTimeout(() => safeZoomToFit(350, 48), 200);
    const t2 = setTimeout(() => safeZoomToFit(350, 48), 650);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [graphData.nodes.length, safeZoomToFit]);

  const makeModuleObject = useCallback(
    (nodeObj: object) => {
      const n = nodeObj as GraphNode;
      const group = new THREE.Group();

      const isFocus = n.id === selectedId || n.id === hoveredId;
      const color = isFocus
        ? "#F4F4F8"
        : needsSet.has(n.id)
        ? "#8B5CF6"
        : reliedBySet.has(n.id)
        ? "#22D3EE"
        : "#7C6CE0";

      const radius = Math.max(4.5, Math.min(9.5, n.val * 1.15));
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 18, 18),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: isFocus ? 0.85 : 0.45,
          roughness: 0.35,
          metalness: 0.15,
        })
      );
      group.add(sphere);

      // Crisp billboarded sprite label above the module circle
      const labelText =
        n.name.length > 26 ? `${n.name.slice(0, 23)}...` : n.name;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const font = "600 24px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.font = font;
        const textWidth = Math.ceil(ctx.measureText(labelText).width);
        const padX = 18;
        canvas.width = Math.max(96, textWidth + padX * 2);
        canvas.height = 42;

        ctx.font = font;
        ctx.fillStyle = "rgba(13, 14, 24, 0.86)";
        ctx.strokeStyle = isFocus
          ? "rgba(34, 211, 238, 0.9)"
          : "rgba(167, 139, 250, 0.5)";
        ctx.lineWidth = 2;

        const r = 12;
        ctx.beginPath();
        ctx.roundRect(2, 2, canvas.width - 4, canvas.height - 4, r);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#F4F4F8";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(labelText, canvas.width / 2, canvas.height / 2 + 1);

        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        const spriteMat = new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          depthTest: false,
        });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.set(canvas.width * 0.16, canvas.height * 0.16, 1);
        sprite.position.set(0, radius + 7.5, 0);
        group.add(sprite);
      }

      return group;
    },
    [selectedId, hoveredId, needsSet, reliedBySet]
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
        nodeThreeObject={makeModuleObject}
        nodeThreeObjectExtend={false}
        linkOpacity={0.72}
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
        onEngineStop={() => {
          safeZoomToFit(350, 48);
        }}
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
        onClick={() => safeZoomToFit(450, 40)}
        className="absolute top-3 right-3 px-3 py-1.5 rounded-md bg-[#121426]/85 border border-white/[0.16] hover:border-secondary font-mono text-mono-sm text-on-surface backdrop-blur-md shadow-lg transition-colors"
      >
        Reset view
      </button>

      {/* Hover / Click Module Circle Meaning Label */}
      {inspectedNode && (
        <div className="pointer-events-none absolute bottom-4 left-4 max-w-xs p-3.5 rounded-xl bg-[#121426]/88 border border-electric-violet/55 backdrop-blur-md shadow-[0_16px_40px_rgba(0,0,0,0.55),inset_0_1px_0_0_rgba(255,255,255,0.1)] flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-secondary/15 border border-secondary/40 text-secondary capitalize">
              {inspectedNode.module.layer} module circle
            </span>
            <span className="text-on-surface-variant">
              {hoveredNode ? "Hovered" : "Selected"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-mono-md text-on-surface font-medium truncate">
              {inspectedNode.name}
            </span>
            <span className="font-mono text-mono-sm text-secondary shrink-0">
              {inspectedNode.module.language}
            </span>
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">
            {inspectedNode.module.fileCount} files • Needs{" "}
            <strong className="text-electric-violet">{inspectedNode.needsCount}</strong>{" "}
            • Relied on by{" "}
            <strong className="text-secondary">{inspectedNode.reliedByCount}</strong>
          </p>
        </div>
      )}
    </div>
  );
}
