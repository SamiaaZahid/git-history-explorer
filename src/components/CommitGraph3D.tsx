"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Branch, Commit } from "@/lib/types";

const ForceGraph3D = dynamic(() => import("react-force-graph-3d"), {
  ssr: false,
});

interface CommitGraph3DProps {
  commits: Commit[];
  branches: Branch[];
  selectedHash: string;
  onSelectCommit: (hash: string) => void;
  animationsEnabled: boolean;
}

interface CommitNode3D {
  id: string;
  commit: Commit;
  color: string;
  homeX: number;
  homeY: number;
  homeZ: number;
  fx: number;
  fy: number;
  fz: number;
}

interface CommitLink3D {
  source: string;
  target: string;
  color: string;
}

const MAX_3D_COMMITS = 1000;

const BRANCH_HEX: Record<Branch["color"], string> = {
  violet: "#8B5CF6",
  cyan: "#22D3EE",
  amber: "#FBBF24",
  emerald: "#34D399",
};

/**
 * Interactive animated 3D Commit Graph powered by react-force-graph-3d.
 * One lane per branch, time left-to-right, soft depth per branch, and all merge parents.
 */
export function CommitGraph3D({
  commits,
  branches,
  selectedHash,
  onSelectCommit,
  animationsEnabled,
}: CommitGraph3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<{ zoomToFit?: (ms?: number, pad?: number) => void } | null>(
    null
  );
  const mountedRef = useRef(false);
  const hasFittedRef = useRef(false);
  const [size, setSize] = useState({ width: 720, height: 540 });
  const [hoveredHash, setHoveredHash] = useState<string | null>(null);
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

  const branchLaneMap = useMemo(() => {
    const map = new Map<string, { laneIndex: number; color: string }>();
    branches.forEach((b) => {
      map.set(b.name, {
        laneIndex: b.laneIndex,
        color: BRANCH_HEX[b.color],
      });
    });
    return map;
  }, [branches]);

  const { nodes, links, nodeById, parentMap, childMap } = useMemo(() => {
    // Cap visible commits at MAX_3D_COMMITS and sort chronologically (oldest -> newest, left -> right)
    const chronological = [...commits]
      .slice(0, MAX_3D_COMMITS)
      .sort((a, b) => a.date.localeCompare(b.date));

    const total = chronological.length;
    const xSpacing = total > 200 ? 12 : 24;
    const xOffset = (total * xSpacing) / 2;

    const nodesArr: CommitNode3D[] = [];
    const byId = new Map<string, CommitNode3D>();

    chronological.forEach((commit, idx) => {
      const lane = branchLaneMap.get(commit.branch) ?? {
        laneIndex: 0,
        color: "#8B5CF6",
      };
      const homeX = idx * xSpacing - xOffset;
      const homeY = -lane.laneIndex * 36;
      const homeZ = lane.laneIndex * 28;
      const node: CommitNode3D = {
        id: commit.hash,
        commit,
        color: lane.color,
        homeX,
        homeY,
        homeZ,
        fx: homeX,
        fy: homeY,
        fz: homeZ,
      };
      nodesArr.push(node);
      byId.set(commit.hash, node);
    });

    const linksArr: CommitLink3D[] = [];
    const parents = new Map<string, Set<string>>();
    const children = new Map<string, Set<string>>();

    for (const node of nodesArr) {
      for (const parentHash of node.commit.parents) {
        if (!byId.has(parentHash)) continue;
        linksArr.push({
          source: parentHash,
          target: node.id,
          color: node.color,
        });
        if (!parents.has(node.id)) parents.set(node.id, new Set());
        parents.get(node.id)!.add(parentHash);

        if (!children.has(parentHash)) children.set(parentHash, new Set());
        children.get(parentHash)!.add(node.id);
      }
    }

    return {
      nodes: nodesArr,
      links: linksArr,
      nodeById: byId,
      parentMap: parents,
      childMap: children,
    };
  }, [commits, branchLaneMap]);

  const focusHash = hoveredHash ?? selectedHash;
  const relatedHashes = useMemo(() => {
    const set = new Set<string>();
    if (!focusHash) return set;
    set.add(focusHash);
    parentMap.get(focusHash)?.forEach((h) => set.add(h));
    childMap.get(focusHash)?.forEach((h) => set.add(h));
    return set;
  }, [focusHash, parentMap, childMap]);

  const hoveredNode = hoveredHash ? nodeById.get(hoveredHash) ?? null : null;
  const selectedNode = selectedHash ? nodeById.get(selectedHash) ?? null : null;
  const inspectedNode = hoveredNode ?? selectedNode;
  const showPulses = animationsEnabled && tabVisible && links.length <= 400;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const safeZoomToFit = useCallback((pad = 48) => {
    if (!mountedRef.current || !containerRef.current?.isConnected) return;
    const fg = fgRef.current;
    if (!fg || typeof fg.zoomToFit !== "function") return;
    try {
      // Duration 0 avoids @tweenjs/tween.js cancellation races ("t.remove is not a function").
      fg.zoomToFit(0, pad);
    } catch {
      // Ignore unmount or unready Three race during navigation.
    }
  }, []);

  useEffect(() => {
    hasFittedRef.current = false;
    if (nodes.length === 0) return;
    const t1 = setTimeout(() => {
      if (!hasFittedRef.current) {
        safeZoomToFit(48);
        hasFittedRef.current = true;
      }
    }, 180);
    return () => {
      clearTimeout(t1);
    };
  }, [nodes.length, safeZoomToFit]);

  return (
    <div ref={containerRef} className="relative w-full h-full min-h-[540px]">
      <ForceGraph3D
        ref={fgRef as never}
        width={size.width}
        height={size.height}
        graphData={{ nodes, links }}
        backgroundColor="rgba(10,10,15,0)"
        showNavInfo={false}
        nodeLabel=""
        nodeRelSize={5}
        nodeOpacity={0.95}
        linkOpacity={0.7}
        nodeVal={(node) => {
          const n = node as CommitNode3D;
          if (n.id === focusHash) return 5.5;
          if (n.commit.isMerge) return 3.8;
          return 2.4;
        }}
        nodeColor={(node) => {
          const n = node as CommitNode3D;
          if (n.id === selectedHash || n.id === hoveredHash) return "#F4F4F8";
          if (relatedHashes.has(n.id)) return "#22D3EE";
          return n.color;
        }}
        linkColor={(link) => {
          const l = link as unknown as {
            source: string | CommitNode3D;
            target: string | CommitNode3D;
            color: string;
          };
          const sId = typeof l.source === "string" ? l.source : l.source.id;
          const tId = typeof l.target === "string" ? l.target : l.target.id;
          if (sId === focusHash || tId === focusHash) return "#22D3EE";
          return l.color;
        }}
        linkWidth={(link) => {
          const l = link as unknown as {
            source: string | CommitNode3D;
            target: string | CommitNode3D;
          };
          const sId = typeof l.source === "string" ? l.source : l.source.id;
          const tId = typeof l.target === "string" ? l.target : l.target.id;
          return sId === focusHash || tId === focusHash ? 2.8 : 1.4;
        }}
        linkDirectionalArrowLength={3.5}
        linkDirectionalArrowRelPos={0.9}
        linkDirectionalParticles={showPulses ? 1 : 0}
        linkDirectionalParticleSpeed={0.006}
        linkDirectionalParticleWidth={1.8}
        enableNodeDrag={true}
        onEngineStop={() => {
          if (!hasFittedRef.current) {
            safeZoomToFit(48);
            hasFittedRef.current = true;
          }
        }}
        onNodeDragEnd={(node) => {
          // Spring back to deterministic branch-lane & time-axis position
          const n = node as CommitNode3D;
          n.fx = n.homeX;
          n.fy = n.homeY;
          n.fz = n.homeZ;
        }}
        onNodeHover={(node) => {
          setHoveredHash(node ? (node as CommitNode3D).id : null);
        }}
        onNodeClick={(node) => {
          if (node) onSelectCommit((node as CommitNode3D).id);
        }}
        cooldownTicks={0}
      />

      {/* Reset View button */}
      <button
        type="button"
        onClick={() => safeZoomToFit(40)}
        className="absolute top-3 right-3 px-3 py-1.5 rounded-md bg-surface-container/90 border border-outline-variant hover:border-secondary font-mono text-mono-sm text-on-surface backdrop-blur-md"
      >
        Reset view
      </button>

      {/* Commit count cap notice */}
      {commits.length > MAX_3D_COMMITS && (
        <div className="absolute top-3 left-3 px-3 py-1 rounded-md bg-surface-container/90 border border-outline-variant font-mono text-mono-sm text-on-surface-variant">
          Showing latest {MAX_3D_COMMITS} commits
        </div>
      )}

      {/* Hover / Click Circle Meaning Label */}
      {inspectedNode && (
        <div className="pointer-events-none absolute bottom-4 left-4 max-w-sm p-3.5 rounded-xl bg-[#111320]/90 border border-electric-violet/50 backdrop-blur-md shadow-xl flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-secondary/15 border border-secondary/40 text-secondary">
              {inspectedNode.commit.parents.length > 1
                ? `Merge circle (${inspectedNode.commit.parents.length} parents)`
                : `Commit circle • ${inspectedNode.commit.branch}`}
            </span>
            <span className="text-on-surface-variant">
              {hoveredNode ? "Hovered" : "Selected"}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-mono-sm">
            <span className="text-secondary">{inspectedNode.commit.shortHash}</span>
            <span className="text-on-surface-variant truncate">
              {inspectedNode.commit.author}
            </span>
          </div>
          <p className="font-title text-title-sm text-on-surface line-clamp-2">
            {inspectedNode.commit.message}
          </p>
          <p className="font-mono text-mono-sm text-on-surface-variant">
            {inspectedNode.commit.filesChanged} files •{" "}
            {inspectedNode.commit.date.slice(0, 10)}
          </p>
        </div>
      )}
    </div>
  );
}
