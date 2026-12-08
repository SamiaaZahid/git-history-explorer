"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { HelpTooltip } from "@/components/HelpTooltip";
import { ModuleGraph3D } from "@/components/ModuleGraph3D";
import { fetchJsonCached } from "@/lib/clientCache";
import { useActiveRepoId } from "@/lib/useActiveRepoId";
import { useAnimationsEnabled } from "@/lib/useAnimationsEnabled";
import type { Dependency, Module } from "@/lib/types";

interface ModuleFileItem {
  path: string;
  language: string;
  lines: number;
}

interface ModuleDetailResponse {
  module: Module;
  files: ModuleFileItem[];
  dependsOn: Dependency[];
  usedBy: Dependency[];
  summary: string;
  summarySource: "ai" | "fallback";
  model: string;
  cached: boolean;
}

interface ModuleNodeData extends Record<string, unknown> {
  module: Module;
  isSelected: boolean;
  relationToSelected: "selected" | "dependsOn" | "usedBy" | "none";
  hasActiveConnections: boolean;
}

const ModuleNode = memo(function ModuleNode({
  data,
}: NodeProps<Node<ModuleNodeData>>) {
  const { module, isSelected, relationToSelected, hasActiveConnections } = data;

  const surfaceClass = isSelected
    ? "bg-[#1F1A48]/95 border-electric-violet ring-2 ring-electric-violet/45 shadow-[0_0_28px_rgba(139,92,246,0.45),inset_0_1px_0_0_rgba(255,255,255,0.2)]"
    : relationToSelected === "dependsOn"
      ? "bg-[#1C173C]/92 border-electric-violet ring-1 ring-electric-violet/35 shadow-[0_0_22px_rgba(139,92,246,0.28),inset_0_1px_0_0_rgba(255,255,255,0.14)]"
      : relationToSelected === "usedBy"
        ? "bg-[#102235]/92 border-secondary ring-1 ring-secondary/35 shadow-[0_0_22px_rgba(34,211,238,0.28),inset_0_1px_0_0_rgba(255,255,255,0.14)]"
        : `bg-[#121426]/80 border-white/[0.16] hover:border-secondary/70 shadow-[0_12px_30px_rgba(0,0,0,0.5),inset_0_1px_0_0_rgba(255,255,255,0.11)] ${
            hasActiveConnections ? "opacity-55 hover:opacity-100" : ""
          }`;

  return (
    <div
      className={`w-56 p-3.5 rounded-xl border backdrop-blur-md transition-[opacity,border-color,background-color,box-shadow] duration-state-change cursor-pointer ${surfaceClass}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-2 !h-2 !bg-secondary !border-0"
      />
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <span
          title={module.name}
          className="font-mono text-mono-md text-on-surface font-medium break-words leading-snug"
        >
          {module.name}
        </span>
        <span className="px-1.5 py-0.5 rounded-sm bg-white/[0.07] border border-white/[0.08] font-mono text-mono-sm text-secondary shrink-0">
          {module.language}
        </span>
      </div>
      <p className="font-body text-body-sm text-on-surface-variant line-clamp-2 mb-2.5">
        {module.description}
      </p>
      <div className="flex items-center justify-between font-mono text-mono-sm text-on-surface-variant/80 tabular-nums">
        <span>{module.fileCount} files</span>
        <span>{module.linesOfCode.toLocaleString()} loc</span>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-2 !h-2 !bg-electric-violet !border-0"
      />
    </div>
  );
});

const nodeTypes = {
  moduleNode: ModuleNode,
};

const LAYER_ORDER: Module["layer"][] = ["entry", "core", "infra"];

/**
 * Data-driven Module Dependency Map (/modules) powered by React Flow.
 * Violet edges indicate "Depends on" (outgoing from selected module);
 * Cyan edges indicate "Used by" (incoming to selected module).
 */
export function ModuleMapView() {
  const searchParams = useSearchParams();
  const initialSelected = searchParams.get("selected");
  const { repoId, resolving } = useActiveRepoId();
  const { animationsEnabled } = useAnimationsEnabled();
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");

  const [modules, setModules] = useState<Module[]>([]);
  const [dependencies, setDependencies] = useState<Dependency[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>(initialSelected ?? "");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);

  const [moduleDetail, setModuleDetail] = useState<ModuleDetailResponse | null>(
    null
  );
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    if (initialSelected) {
      setSelectedId(initialSelected);
    }
  }, [initialSelected]);

  useEffect(() => {
    if (!repoId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchJsonCached<{
      modules?: Module[];
      dependencies?: Dependency[];
    }>(
      `modules:${repoId}`,
      `/api/repo/${encodeURIComponent(repoId)}/modules`,
      "Failed to analyze modules."
    )
      .then((data) => {
        if (cancelled) return;
        const mods = data.modules ?? [];
        setModules(mods);
        setDependencies(data.dependencies ?? []);
        setSelectedId((prev) =>
          prev && mods.some((m) => m.id === prev) ? prev : mods[0]?.id ?? ""
        );
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load module map."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId]);

  const moduleMap = useMemo(() => {
    const map = new Map<string, Module>();
    modules.forEach((m) => map.set(m.id, m));
    return map;
  }, [modules]);

  const selectedModule = moduleMap.get(selectedId) ?? modules[0] ?? null;

  useEffect(() => {
    if (!repoId || !selectedModule) {
      setModuleDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);

    fetchJsonCached<ModuleDetailResponse>(
      `module-detail:${repoId}:${selectedModule.id}`,
      `/api/repo/${encodeURIComponent(repoId)}/modules/${encodeURIComponent(selectedModule.id)}`
    )
      .then((data) => {
        if (!cancelled) setModuleDetail(data);
      })
      .catch(() => {
        if (!cancelled) setModuleDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId, selectedModule]);

  const dependsOnIds = useMemo(() => {
    if (!selectedModule) return new Set<string>();
    return new Set(
      dependencies
        .filter((d) => d.sourceId === selectedModule.id)
        .map((d) => d.targetId)
    );
  }, [dependencies, selectedModule]);

  const usedByIds = useMemo(() => {
    if (!selectedModule) return new Set<string>();
    return new Set(
      dependencies
        .filter((d) => d.targetId === selectedModule.id)
        .map((d) => d.sourceId)
    );
  }, [dependencies, selectedModule]);

  const nodes = useMemo<Node<ModuleNodeData>[]>(() => {
    const grouped = new Map<Module["layer"], Module[]>();
    LAYER_ORDER.forEach((l) => grouped.set(l, []));
    modules.forEach((m) => {
      const list = grouped.get(m.layer) ?? [];
      list.push(m);
      grouped.set(m.layer, list);
    });

    const result: Node<ModuleNodeData>[] = [];
    const colGap = 280;
    const rowGap = 185;

    const hasActiveConnections = dependsOnIds.size > 0 || usedByIds.size > 0;

    LAYER_ORDER.forEach((layer, rowIdx) => {
      const rowModules = grouped.get(layer) ?? [];
      const rowWidth = (rowModules.length - 1) * colGap;
      rowModules.forEach((mod, colIdx) => {
        const isSelected = selectedModule?.id === mod.id;
        const relationToSelected: ModuleNodeData["relationToSelected"] =
          isSelected
            ? "selected"
            : dependsOnIds.has(mod.id)
              ? "dependsOn"
              : usedByIds.has(mod.id)
                ? "usedBy"
                : "none";

        result.push({
          id: mod.id,
          type: "moduleNode",
          position: {
            x: colIdx * colGap - rowWidth / 2 + 320,
            y: rowIdx * rowGap + 40,
          },
          data: {
            module: mod,
            isSelected,
            relationToSelected,
            hasActiveConnections,
          },
        });
      });
    });

    return result;
  }, [modules, selectedModule, dependsOnIds, usedByIds]);

  const edges = useMemo<Edge[]>(() => {
    const hasActiveConnections = dependsOnIds.size > 0 || usedByIds.size > 0;
    return dependencies.map((dep) => {
      const isDependsOn = selectedModule?.id === dep.sourceId;
      const isUsedBy = selectedModule?.id === dep.targetId;
      const isConnected = isDependsOn || isUsedBy;
      const stroke = isDependsOn
        ? "#8B5CF6"
        : isUsedBy
          ? "#22D3EE"
          : "#94A3B8";

      return {
        id: dep.id,
        source: dep.sourceId,
        target: dep.targetId,
        type: "smoothstep",
        animated: isConnected,
        zIndex: isConnected ? 20 : 1,
        label: isConnected ? `${dep.importCount} imports` : undefined,
        labelStyle: {
          fill: isDependsOn ? "#DDD6FE" : "#A5F3FC",
          fontSize: 11,
          fontFamily: "var(--font-jetbrains-mono)",
        },
        labelBgStyle: {
          fill: "#12121C",
          fillOpacity: 0.92,
        },
        style: {
          stroke,
          strokeWidth: isConnected ? 3 : 1.75,
          opacity: isConnected ? 1 : hasActiveConnections ? 0.34 : 0.78,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: isConnected ? 18 : 14,
          height: isConnected ? 18 : 14,
          color: stroke,
        },
      };
    });
  }, [dependencies, selectedModule, dependsOnIds, usedByIds]);

  const dependsOnModules = useMemo(
    () =>
      Array.from(dependsOnIds)
        .map((id) => moduleMap.get(id))
        .filter((m): m is Module => Boolean(m)),
    [dependsOnIds, moduleMap]
  );

  const usedByModules = useMemo(
    () =>
      Array.from(usedByIds)
        .map((id) => moduleMap.get(id))
        .filter((m): m is Module => Boolean(m)),
    [usedByIds, moduleMap]
  );

  const inspectedModule = useMemo(() => {
    if (hoveredId) return moduleMap.get(hoveredId) ?? selectedModule;
    return selectedModule;
  }, [hoveredId, moduleMap, selectedModule]);

  const inspectedCounts = useMemo(() => {
    if (!inspectedModule) return { needs: 0, reliedBy: 0 };
    let needs = 0;
    let reliedBy = 0;
    for (const d of dependencies) {
      if (d.sourceId === inspectedModule.id) needs += 1;
      if (d.targetId === inspectedModule.id) reliedBy += 1;
    }
    return { needs, reliedBy };
  }, [dependencies, inspectedModule]);

  const handleNodeClick = useCallback((_: unknown, node: Node) => {
    setSelectedId(node.id);
  }, []);

  const handleNodeMouseEnter = useCallback((_: unknown, node: Node) => {
    setHoveredId(node.id);
  }, []);

  const handleNodeMouseLeave = useCallback(() => {
    setHoveredId(null);
  }, []);

  if (resolving || loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
        Analyzing module dependencies from default branch...
      </div>
    );
  }

  if (!repoId) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
        <span
          className="material-symbols-outlined text-headline-lg text-on-surface-variant"
          aria-hidden="true"
        >
          hub
        </span>
        <h1 className="font-title text-title-lg text-on-surface">
          No repository analyzed yet
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          Analyze a public GitHub repository first to inspect its static module
          dependency map.
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
        >
          Analyze a Repository
        </Link>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
        <span
          className="material-symbols-outlined text-headline-lg text-error"
          aria-hidden="true"
        >
          error
        </span>
        <h1 className="font-title text-title-lg text-on-surface">
          Unable to load module map
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          {error}
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
        >
          Return to Landing
        </Link>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-screen">
      {/* Centre: Data-Driven React Flow Module Graph */}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="px-gutter-lg py-gutter-md border-b border-outline-variant bg-surface/80 backdrop-blur-md flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2.5">
                <h1 className="font-headline text-headline-md text-on-surface">
                  Structure
                </h1>
                <HelpTooltip
                  term="dependency"
                  explanation="One folder imports code from another folder. Arrows point from the folder that needs it to the folder that provides it."
                />
                <span className="font-mono text-mono-sm text-secondary tabular-nums">
                  {modules.length} folders • {dependencies.length} connections
                </span>
              </div>
              <p className="font-body text-body-sm text-on-surface-variant">
                Each card is a folder in the codebase. Arrows show which folders rely on others.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Graph view mode"
                className="inline-flex rounded-md border border-outline-variant bg-surface-container p-0.5 font-mono text-mono-sm"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("2d")}
                  className={`px-2.5 py-1 rounded-sm transition-colors ${viewMode === "2d"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant hover:text-on-surface"
                    }`}
                >
                  2D
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("3d")}
                  className={`px-2.5 py-1 rounded-sm transition-colors ${viewMode === "3d"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant hover:text-on-surface"
                    }`}
                >
                  3D
                </button>
              </div>
              <button
                type="button"
                onClick={() => setLegendOpen((prev) => !prev)}
                className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant hover:text-on-surface hover:border-secondary transition-colors duration-state-change"
              >
                {legendOpen ? "Hide legend" : "Legend"}
              </button>
            </div>
          </div>
          {legendOpen && (
            <div className="pt-2 border-t border-outline-variant/60 flex flex-wrap items-center gap-4 font-mono text-mono-sm text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-electric-violet" />
                Needs (imported by selected folder)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-secondary" />
                Files that rely on this (imports selected folder)
              </span>
            </div>
          )}
        </header>

        <div className="relative flex-1 h-[560px] lg:h-[calc(100vh-96px)] min-h-[540px] bg-surface-container-lowest/40">
          {viewMode === "2d" && modules.length > 0 && dependencies.length === 0 && (
            <div className="pointer-events-none absolute top-3 left-3 z-20 px-3 py-1.5 rounded-lg bg-white/[0.05] border border-white/[0.08] backdrop-blur-md font-body text-body-sm text-on-surface-variant">
              Folders detected, with 0 internal import connections between them. Click any folder card to inspect its files.
            </div>
          )}
          {modules.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 gap-2">
              <p className="font-title text-title-md text-on-surface">
                No source modules detected
              </p>
              <p className="font-body text-body-sm text-on-surface-variant">
                The default branch did not contain recognizable source folders.
              </p>
            </div>
          ) : viewMode === "3d" ? (
            <div className="h-full w-full p-3">
              <div className="h-full w-full rounded-xl bg-[#0D0F1E]/75 backdrop-blur-md border border-white/[0.14] shadow-[0_20px_48px_rgba(0,0,0,0.55),inset_0_1px_0_0_rgba(255,255,255,0.08)] overflow-hidden">
                <ModuleGraph3D
                  modules={modules}
                  dependencies={dependencies}
                  selectedId={selectedModule?.id ?? ""}
                  onSelectModule={setSelectedId}
                  animationsEnabled={animationsEnabled}
                />
              </div>
            </div>
          ) : (
            <>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodeClick={handleNodeClick}
                onNodeMouseEnter={handleNodeMouseEnter}
                onNodeMouseLeave={handleNodeMouseLeave}
                fitView
                fitViewOptions={{ padding: 0.2 }}
                proOptions={{ hideAttribution: true }}
              >
                <Background color="#262638" gap={24} size={1} />
                <Controls
                  showInteractive={false}
                  className="!bg-[#0D0E1A]/85 !backdrop-blur-md !border-white/[0.14] [&>button]:!bg-transparent [&>button]:!border-white/[0.1] [&>button]:!text-on-surface"
                />
              </ReactFlow>
              {inspectedModule && (
                <div className="pointer-events-none absolute bottom-4 left-16 max-w-xs p-3.5 rounded-xl bg-[#0D0E1A]/90 border border-electric-violet/45 backdrop-blur-md shadow-[0_16px_40px_rgba(0,0,0,0.55),inset_0_1px_0_0_rgba(255,255,255,0.08)] flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="px-2 py-0.5 rounded-full bg-secondary/15 border border-secondary/40 text-secondary capitalize">
                      {inspectedModule.layer} module
                    </span>
                    <span className="text-on-surface-variant">
                      {hoveredId ? "Hovered" : "Selected"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-mono-md text-on-surface font-medium truncate">
                      {inspectedModule.name}
                    </span>
                    <span className="font-mono text-mono-sm text-secondary shrink-0">
                      {inspectedModule.language}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {inspectedModule.fileCount} files •{" "}
                    {inspectedModule.linesOfCode.toLocaleString()} loc • Needs{" "}
                    <strong className="text-electric-violet">
                      {inspectedCounts.needs}
                    </strong>{" "}
                    • Relied on by{" "}
                    <strong className="text-secondary">
                      {inspectedCounts.reliedBy}
                    </strong>
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Right: Selected Module Inspector */}
      <aside className="w-full lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-outline-variant bg-surface-container-low/90 backdrop-blur-md p-6 flex flex-col gap-6 overflow-y-auto">
        {selectedModule ? (
          <>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm text-secondary">
                  Selected module
                </span>
                {moduleDetail && (
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    {moduleDetail.summarySource === "ai" ? "AI summary" : "Rule-based"}
                  </span>
                )}
              </div>
              <h2 className="font-mono text-headline-md text-on-surface">
                {selectedModule.name}
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                {detailLoading
                  ? "Loading module summary..."
                  : moduleDetail?.summary ?? selectedModule.description}
              </p>
            </div>

            {/* Needs (Violet) */}
            <section className="flex flex-col gap-2.5">
              <h3 className="font-label text-label-sm text-on-surface-variant">
                Needs ({dependsOnModules.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                {dependsOnModules.length === 0 ? (
                  <span className="font-body text-body-sm text-outline">
                    Does not need any other folders.
                  </span>
                ) : (
                  dependsOnModules.map((mod) => (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setSelectedId(mod.id)}
                      className="px-2.5 py-1 rounded-sm bg-primary-container/80 border border-electric-violet/40 hover:border-electric-violet font-mono text-mono-sm text-on-primary-container transition-colors duration-state-change"
                    >
                      {mod.name}
                    </button>
                  ))
                )}
              </div>
            </section>

            {/* Files that rely on this (Cyan) */}
            <section className="flex flex-col gap-2.5">
              <h3 className="font-label text-label-sm text-on-surface-variant">
                Files that rely on this ({usedByModules.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                {usedByModules.length === 0 ? (
                  <span className="font-body text-body-sm text-outline">
                    No other folders rely on this yet.
                  </span>
                ) : (
                  usedByModules.map((mod) => (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setSelectedId(mod.id)}
                      className="px-2.5 py-1 rounded-sm bg-secondary-container/80 border border-secondary/40 hover:border-secondary font-mono text-mono-sm text-on-secondary-container transition-colors duration-state-change"
                    >
                      {mod.name}
                    </button>
                  ))
                )}
              </div>
            </section>

            {/* Module Metrics */}
            <section className="flex flex-col gap-2.5">
              <h3 className="font-label text-label-sm text-on-surface-variant">
                Module metrics
              </h3>
              <div className="flex flex-col gap-2">
                <div className="px-3 py-2 rounded-md bg-surface-container border border-outline-variant flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    Entry path
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface truncate max-w-[190px]">
                    {selectedModule.path}
                  </span>
                </div>
                <div className="px-3 py-2 rounded-md bg-surface-container border border-outline-variant flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    Files / LOC
                  </span>
                  <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                    {selectedModule.fileCount} files •{" "}
                    {selectedModule.linesOfCode.toLocaleString()} loc
                  </span>
                </div>
                <div className="px-3 py-2 rounded-md bg-surface-container border border-outline-variant flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    Commit touches
                  </span>
                  <span className="font-mono text-mono-sm text-secondary tabular-nums">
                    {selectedModule.commitCount} commits
                  </span>
                </div>
              </div>
            </section>

            {/* Real Files in Module */}
            {moduleDetail && moduleDetail.files.length > 0 && (
              <section className="flex flex-col gap-2.5">
                <h3 className="font-label text-label-sm text-on-surface-variant">
                  Files ({moduleDetail.files.length})
                </h3>
                <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto">
                  {moduleDetail.files.slice(0, 40).map((file) => (
                    <div
                      key={file.path}
                      className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant flex items-center justify-between gap-2"
                    >
                      <span className="font-mono text-mono-sm text-on-surface truncate">
                        {file.path}
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant shrink-0 tabular-nums">
                        {file.lines}L
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center font-body text-body-sm text-on-surface-variant">
            No modules available.
          </div>
        )}
      </aside>
    </div>
  );
}
