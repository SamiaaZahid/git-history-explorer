import type {
  AnalysisStep,
  Branch,
  ChatMessage,
  Commit,
  CommitActivityPoint,
  ContributorStat,
  Dependency,
  HotspotFile,
  LanguageBreakdown,
  Module,
  RepoSummary,
  SampleRepo,
} from "./types";

/**
 * Sample repository summary used for UI development before live Git ingestion.
 */
export const mockRepoSummary: RepoSummary = {
  owner: "acme-labs",
  name: "stream-engine",
  fullName: "acme-labs/stream-engine",
  url: "https://github.com/acme-labs/stream-engine",
  description:
    "Deterministic event-stream parser, dependency indexer, and incremental cache runtime.",
  defaultBranch: "main",
  totalCommits: 418,
  totalBranches: 4,
  totalContributors: 12,
  totalFiles: 86,
  primaryLanguage: "TypeScript",
  analyzedAt: "2026-12-07T19:45:00Z",
};

/**
 * Quick-start sample repositories displayed on the landing page.
 */
export const mockSampleRepos: SampleRepo[] = [
  {
    fullName: "vercel/next.js",
    url: "https://github.com/vercel/next.js",
    description: "The React Framework for the Web",
    language: "TypeScript",
  },
  {
    fullName: "pmndrs/zustand",
    url: "https://github.com/pmndrs/zustand",
    description: "Bear necessities for state management in React",
    language: "TypeScript",
  },
  {
    fullName: "xyflow/xyflow",
    url: "https://github.com/xyflow/xyflow",
    description: "Customizable node-based UIs and interactive diagrams",
    language: "TypeScript",
  },
];

/**
 * Simulated analysis pipeline steps for the /analyze loading screen.
 */
export const mockAnalysisSteps: AnalysisStep[] = [
  {
    id: "step-clone",
    label: "Cloning public repository metadata",
    status: "done",
    detail: "418 objects fetched into .cache/",
  },
  {
    id: "step-commits",
    label: "Building commit DAG & branch lanes",
    status: "done",
    detail: "4 branches, 418 commits indexed",
  },
  {
    id: "step-ast",
    label: "Scanning imports & module dependency graph",
    status: "active",
    detail: "7 of 7 modules mapped",
  },
  {
    id: "step-summary",
    label: "Preparing citation index for AI Q&A",
    status: "pending",
    detail: "Waiting for AST pass",
  },
];

/**
 * Git branches rendered as lanes in the Explorer commit graph.
 */
export const mockBranches: Branch[] = [
  {
    name: "main",
    headHash: "9f4c2a1",
    isDefault: true,
    laneIndex: 0,
    color: "violet",
    commitCount: 312,
  },
  {
    name: "feat/ast-cache",
    headHash: "c71e8b4",
    isDefault: false,
    laneIndex: 1,
    color: "cyan",
    commitCount: 48,
  },
  {
    name: "fix/backpressure",
    headHash: "4d90a3e",
    isDefault: false,
    laneIndex: 2,
    color: "amber",
    commitCount: 34,
  },
  {
    name: "chore/worker-pool",
    headHash: "e28b119",
    isDefault: false,
    laneIndex: 3,
    color: "emerald",
    commitCount: 24,
  },
];

/**
 * Recent commits with realistic parent links, diff stats, and optional reasons.
 */
export const mockCommits: Commit[] = [
  {
    hash: "9f4c2a1d88f30a4e12b7c9084e1f2d3a5b6c7d8e",
    shortHash: "9f4c2a1",
    message: "merge: integrate incremental AST cache into main pipeline",
    body: "Reduces repeat repository scan time by reusing unchanged tree hashes in .cache/.",
    author: "Elena Vance",
    authorInitials: "EV",
    date: "2h ago",
    branch: "main",
    parents: ["7a19d04", "c71e8b4"],
    filesChanged: 6,
    insertions: 184,
    deletions: 42,
    files: ["src/core/pipeline.ts", "src/cache/store.ts", "src/ast/walker.ts"],
    tag: "v1.4.0",
  },
  {
    hash: "c71e8b409a12b34c56d78e90f1a2b3c4d5e6f7a8",
    shortHash: "c71e8b4",
    message: "feat(cache): key module import snapshots by tree SHA",
    body: "Keying snapshots by Git tree SHA avoids invalidating the whole cache on branch switches.",
    author: "Marcus Chen",
    authorInitials: "MC",
    date: "5h ago",
    branch: "feat/ast-cache",
    parents: ["b20f6e2"],
    filesChanged: 3,
    insertions: 112,
    deletions: 19,
    files: ["src/cache/store.ts", "src/cache/key.ts"],
  },
  {
    hash: "7a19d043e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0",
    shortHash: "7a19d04",
    message: "fix(parser): guard against truncated UTF-8 chunks at buffer boundaries",
    body: "Multi-byte sequences split across 64KB stream reads previously emitted replacement characters.",
    author: "Priya Nair",
    authorInitials: "PN",
    date: "1d ago",
    branch: "main",
    parents: ["4d90a3e"],
    filesChanged: 2,
    insertions: 47,
    deletions: 11,
    files: ["src/parser/decoder.ts", "tests/parser/decoder.test.ts"],
  },
  {
    hash: "4d90a3e11c22d33e44f55a66b77c88d99e00f11a",
    shortHash: "4d90a3e",
    message: "fix(stream): apply high-water mark backpressure to reader queue",
    body: "Prevents unbounded memory growth when downstream consumers pause.",
    author: "Elena Vance",
    authorInitials: "EV",
    date: "2d ago",
    branch: "fix/backpressure",
    parents: ["81c5f90"],
    filesChanged: 4,
    insertions: 95,
    deletions: 28,
    files: ["src/stream/queue.ts", "src/stream/controller.ts"],
  },
  {
    hash: "b20f6e244a55b66c77d88e99f00a11b22c33d44e",
    shortHash: "b20f6e2",
    message: "refactor(ast): extract TypeScript import resolver into pure helper",
    author: "Marcus Chen",
    authorInitials: "MC",
    date: "3d ago",
    branch: "feat/ast-cache",
    parents: ["81c5f90"],
    filesChanged: 5,
    insertions: 138,
    deletions: 164,
    files: ["src/ast/resolver.ts", "src/ast/walker.ts"],
  },
  {
    hash: "e28b11977f88e99d00c11b22a33f44e55d66c77b",
    shortHash: "e28b119",
    message: "chore(workers): bound concurrent git subprocesses to CPU count",
    body: "Avoids spawning excessive git-cat-file processes on large monorepos.",
    author: "David Kim",
    authorInitials: "DK",
    date: "4d ago",
    branch: "chore/worker-pool",
    parents: ["81c5f90"],
    filesChanged: 2,
    insertions: 34,
    deletions: 9,
    files: ["src/workers/pool.ts"],
  },
  {
    hash: "81c5f9066e77d88c99b00a11f22e33d44c55b66a",
    shortHash: "81c5f90",
    message: "feat(cli): expose JSON output mode for CI inspection",
    author: "Priya Nair",
    authorInitials: "PN",
    date: "6d ago",
    branch: "main",
    parents: ["3c7a1d2"],
    filesChanged: 3,
    insertions: 68,
    deletions: 14,
    files: ["src/cli/index.ts", "src/cli/formatters.ts"],
  },
];

/**
 * Modules discovered from static source-code analysis.
 */
export const mockModules: Module[] = [
  {
    id: "mod-cli",
    name: "src/cli",
    path: "src/cli/index.ts",
    description: "CLI entry point, argument parsing, and JSON/table output formatters.",
    layer: "entry",
    fileCount: 6,
    linesOfCode: 740,
    commitCount: 42,
    language: "TypeScript",
  },
  {
    id: "mod-pipeline",
    name: "src/core/pipeline",
    path: "src/core/pipeline.ts",
    description: "Coordinates repository ingestion, AST walking, and snapshot persistence.",
    layer: "entry",
    fileCount: 8,
    linesOfCode: 1120,
    commitCount: 79,
    language: "TypeScript",
  },
  {
    id: "mod-parser",
    name: "src/parser",
    path: "src/parser/decoder.ts",
    description: "Chunked UTF-8 stream decoder and token scanner.",
    layer: "core",
    fileCount: 14,
    linesOfCode: 1860,
    commitCount: 94,
    language: "TypeScript",
  },
  {
    id: "mod-ast",
    name: "src/ast",
    path: "src/ast/walker.ts",
    description: "Static import/export extractor and module graph builder.",
    layer: "core",
    fileCount: 12,
    linesOfCode: 1540,
    commitCount: 68,
    language: "TypeScript",
  },
  {
    id: "mod-stream",
    name: "src/stream",
    path: "src/stream/controller.ts",
    description: "Backpressure-aware reader queue and async iterator utilities.",
    layer: "core",
    fileCount: 9,
    linesOfCode: 980,
    commitCount: 53,
    language: "TypeScript",
  },
  {
    id: "mod-cache",
    name: "src/cache",
    path: "src/cache/store.ts",
    description: "Local disk cache keyed by Git tree SHA.",
    layer: "infra",
    fileCount: 5,
    linesOfCode: 610,
    commitCount: 37,
    language: "TypeScript",
  },
  {
    id: "mod-workers",
    name: "src/workers",
    path: "src/workers/pool.ts",
    description: "Bounded subprocess pool for concurrent Git object reads.",
    layer: "infra",
    fileCount: 4,
    linesOfCode: 490,
    commitCount: 29,
    language: "TypeScript",
  },
];

/**
 * Directed module dependencies (source imports target).
 */
export const mockDependencies: Dependency[] = [
  {
    id: "dep-cli-pipeline",
    sourceId: "mod-cli",
    targetId: "mod-pipeline",
    importCount: 5,
    symbols: ["runPipeline", "PipelineOptions"],
  },
  {
    id: "dep-pipeline-parser",
    sourceId: "mod-pipeline",
    targetId: "mod-parser",
    importCount: 7,
    symbols: ["createDecoder", "scanTokens"],
  },
  {
    id: "dep-pipeline-ast",
    sourceId: "mod-pipeline",
    targetId: "mod-ast",
    importCount: 6,
    symbols: ["walkImports", "buildDependencyMap"],
  },
  {
    id: "dep-pipeline-cache",
    sourceId: "mod-pipeline",
    targetId: "mod-cache",
    importCount: 4,
    symbols: ["readSnapshot", "writeSnapshot"],
  },
  {
    id: "dep-parser-stream",
    sourceId: "mod-parser",
    targetId: "mod-stream",
    importCount: 4,
    symbols: ["BackpressureQueue"],
  },
  {
    id: "dep-ast-workers",
    sourceId: "mod-ast",
    targetId: "mod-workers",
    importCount: 3,
    symbols: ["WorkerPool"],
  },
  {
    id: "dep-stream-workers",
    sourceId: "mod-stream",
    targetId: "mod-workers",
    importCount: 2,
    symbols: ["scheduleTask"],
  },
  {
    id: "dep-cache-workers",
    sourceId: "mod-cache",
    targetId: "mod-workers",
    importCount: 2,
    symbols: ["hashTreeObject"],
  },
];

/**
 * Suggested starter questions for the Ask the Repo page.
 */
export const mockSuggestedQuestions: string[] = [
  "Why was tree-SHA caching added to the AST pipeline?",
  "How does the parser handle split UTF-8 byte sequences?",
  "Which modules depend on src/workers/pool.ts?",
  "What caused the backpressure change in src/stream?",
];

/**
 * Initial grounded conversation for the Ask the Repo screen.
 */
export const mockChatMessages: ChatMessage[] = [
  {
    id: "msg-1",
    role: "user",
    content: "Why was tree-SHA caching added and how does it interact with the pipeline?",
    timestamp: "20:14",
  },
  {
    id: "msg-2",
    role: "assistant",
    content:
      "Commit c71e8b4 introduced tree-SHA snapshot keying in src/cache/store.ts and src/cache/key.ts so switching branches does not invalidate cached module import snapshots. Commit 9f4c2a1 then integrated that incremental AST cache into src/core/pipeline.ts and src/ast/walker.ts to reduce repeat repository scan time by reusing unchanged tree hashes in .cache/.",
    timestamp: "20:14",
    citations: [
      {
        id: "cit-1",
        kind: "commit",
        label: "c71e8b4",
        ref: "c71e8b409a12b34c56d78e90f1a2b3c4d5e6f7a8",
        snippet: "feat(cache): key module import snapshots by tree SHA",
      },
      {
        id: "cit-2",
        kind: "commit",
        label: "9f4c2a1",
        ref: "9f4c2a1d88f30a4e12b7c9084e1f2d3a5b6c7d8e",
        snippet: "merge: integrate incremental AST cache into main pipeline",
      },
      {
        id: "cit-3",
        kind: "file",
        label: "src/cache/store.ts",
        ref: "src/cache/store.ts",
        lineRange: "L18-L64",
        snippet: "Local disk cache keyed by Git tree SHA.",
      },
      {
        id: "cit-4",
        kind: "file",
        label: "src/core/pipeline.ts",
        ref: "src/core/pipeline.ts",
        lineRange: "L42-L91",
        snippet: "Coordinates repository ingestion, AST walking, and snapshot persistence.",
      },
    ],
  },
];

/**
 * Contributor statistics for the Insights bento dashboard.
 */
export const mockContributors: ContributorStat[] = [
  {
    name: "Elena Vance",
    initials: "EV",
    commits: 148,
    additions: 6420,
    deletions: 2180,
    topModule: "src/core/pipeline",
  },
  {
    name: "Marcus Chen",
    initials: "MC",
    commits: 112,
    additions: 4890,
    deletions: 1940,
    topModule: "src/ast",
  },
  {
    name: "Priya Nair",
    initials: "PN",
    commits: 89,
    additions: 3210,
    deletions: 870,
    topModule: "src/parser",
  },
  {
    name: "David Kim",
    initials: "DK",
    commits: 69,
    additions: 2150,
    deletions: 640,
    topModule: "src/workers",
  },
];

/**
 * Commit activity over recent weeks for the Insights chart.
 */
export const mockCommitActivity: CommitActivityPoint[] = [
  { label: "W1", commits: 28, merges: 4 },
  { label: "W2", commits: 42, merges: 6 },
  { label: "W3", commits: 35, merges: 5 },
  { label: "W4", commits: 58, merges: 9 },
  { label: "W5", commits: 49, merges: 7 },
  { label: "W6", commits: 64, merges: 11 },
  { label: "W7", commits: 53, merges: 8 },
  { label: "W8", commits: 89, merges: 14 },
];

/**
 * Highest-churn files in the analyzed repository.
 */
export const mockHotspots: HotspotFile[] = [
  { path: "src/core/pipeline.ts", churnCommits: 41, authors: 6, lines: 312 },
  { path: "src/parser/decoder.ts", churnCommits: 34, authors: 5, lines: 248 },
  { path: "src/ast/walker.ts", churnCommits: 29, authors: 4, lines: 276 },
  { path: "src/stream/controller.ts", churnCommits: 23, authors: 3, lines: 194 },
  { path: "src/cache/store.ts", churnCommits: 19, authors: 4, lines: 168 },
];

/**
 * Language breakdown across tracked files.
 */
export const mockLanguages: LanguageBreakdown[] = [
  { name: "TypeScript", percentage: 84, files: 72, color: "violet" },
  { name: "JSON / Config", percentage: 9, files: 8, color: "cyan" },
  { name: "Markdown", percentage: 5, files: 4, color: "amber" },
  { name: "Shell", percentage: 2, files: 2, color: "emerald" },
];
