/**
 * Domain types for Git History Explorer.
 * All data rendered across routes must conform to these interfaces
 * so components remain completely repository-agnostic.
 */

/** Represents a single Git commit in the repository history. */
export interface Commit {
  /** Full 40-character SHA-1 commit hash. */
  hash: string;
  /** Short 7-character commit hash for compact UI display. */
  shortHash: string;
  /** Commit subject line (first line of commit message). */
  message: string;
  /** Optional extended commit body explaining why the change was made. */
  body?: string;
  /** Author display name. */
  author: string;
  /** Author email address from Git commit metadata. */
  email?: string;
  /** Author initials for compact avatar badges. */
  authorInitials: string;
  /** ISO 8601 timestamp or human-readable relative date string. */
  date: string;
  /** Primary branch name associated with this commit lane. */
  branch: string;
  /** All branches containing this commit. */
  branches?: string[];
  /** Whether this commit has more than one parent. */
  isMerge?: boolean;
  /** Parent commit hashes (more than one indicates a merge commit). */
  parents: string[];
  /** Number of files modified in this commit. */
  filesChanged: number;
  /** Lines added in this commit. */
  insertions: number;
  /** Lines deleted in this commit. */
  deletions: number;
  /** Optional list of key file paths touched by this commit. */
  files?: string[];
  /** Optional tag or release label attached to this commit. */
  tag?: string;
}

/** Represents a single file change inside a commit diff. */
export interface CommitFileChange {
  /** Repository-relative file path. */
  path: string;
  /** Change type detected from Git trees. */
  status: "added" | "modified" | "deleted";
  /** Number of added lines. */
  additions: number;
  /** Number of deleted lines. */
  deletions: number;
}

/** Full commit details returned by GET /api/repo/[id]/commit/[hash]. */
export interface CommitDetail {
  /** Core commit metadata. */
  commit: Commit;
  /** Full parent commit hashes. */
  parents: string[];
  /** All branches containing this commit. */
  branches: string[];
  /** Per-file diff breakdown. */
  files: CommitFileChange[];
  /** Module/directory prefixes touched by this commit. */
  touchedModules: string[];
}

/** Represents a Git branch tracked in the repository. */
export interface Branch {
  /** Branch name (e.g. "main", "feat/streaming-parser"). */
  name: string;
  /** Short hash of the branch head commit. */
  headHash: string;
  /** Whether this is the repository default branch. */
  isDefault: boolean;
  /** Visual lane index for the commit graph. */
  laneIndex: number;
  /** Accent color token for the branch lane ("violet" | "cyan" | "amber" | "emerald"). */
  color: "violet" | "cyan" | "amber" | "emerald";
  /** Total commits ahead of base or in this lane. */
  commitCount: number;
}

/** Represents a logical source module or directory in the codebase. */
export interface Module {
  /** Unique module identifier (e.g. "mod-core-parser"). */
  id: string;
  /** Module display name or relative path (e.g. "src/lib/git"). */
  name: string;
  /** Relative directory or entry file path. */
  path: string;
  /** Brief factual description of the module's responsibility. */
  description: string;
  /** Architectural tier or layer for initial layout grouping. */
  layer: "entry" | "core" | "infra";
  /** Number of source files inside this module. */
  fileCount: number;
  /** Total lines of code in this module. */
  linesOfCode: number;
  /** Recent commit count touching this module. */
  commitCount: number;
  /** Primary language of the module. */
  language: string;
}

/** Represents a directed import/dependency edge between two modules. */
export interface Dependency {
  /** Unique edge identifier. */
  id: string;
  /** ID of the module that imports/depends on the target. */
  sourceId: string;
  /** ID of the module being imported/used by the source. */
  targetId: string;
  /** Number of import references between source and target. */
  importCount: number;
  /** Optional source module name/identifier alias. */
  from?: string;
  /** Optional target module name/identifier alias. */
  to?: string;
  /** Optional import reference count alias. */
  count?: number;
  /** Optional example source/target file paths for this dependency edge. */
  exampleFiles?: string[];
  /** Optional sample imported symbols. */
  symbols?: string[];
}

/** Represents a verifiable citation to a commit or source file. */
export interface Citation {
  /** Unique citation identifier. */
  id: string;
  /** Citation type: commit hash or source file path. */
  kind: "commit" | "file";
  /** Short label shown in pill badges (e.g. "a1b2c3d" or "src/parser.ts"). */
  label: string;
  /** Full commit hash or repository-relative file path. */
  ref: string;
  /** Optional line range for file citations (e.g. "L42-L68"). */
  lineRange?: string;
  /** Brief excerpt or commit subject supporting the claim. */
  snippet: string;
}

/** High-level repository summary computed from real Git metadata. */
export interface RepoSummary {
  /** Owner or organization slug. */
  owner: string;
  /** Repository name. */
  name: string;
  /** Full "owner/name" identifier. */
  fullName: string;
  /** Canonical repository URL. */
  url: string;
  /** Short repository description. */
  description: string;
  /** Default branch name. */
  defaultBranch: string;
  /** Total commits analyzed. */
  totalCommits: number;
  /** Total branches discovered. */
  totalBranches: number;
  /** Total contributors in analyzed history. */
  totalContributors: number;
  /** Total tracked files in the repository. */
  totalFiles: number;
  /** Primary programming language. */
  primaryLanguage: string;
  /** Timestamp of the last local analysis. */
  analyzedAt: string;
}

/** Analysis pipeline stage shown on the /analyze loading screen. */
export interface AnalysisStep {
  /** Unique step identifier. */
  id: string;
  /** Human-readable step title. */
  label: string;
  /** Current step status. */
  status: "done" | "active" | "pending";
  /** Optional factual detail (e.g. object count or duration). */
  detail?: string;
}

/** Contributor activity record for the Insights screen. */
export interface ContributorStat {
  /** Contributor name. */
  name: string;
  /** Optional contributor email from Git commit metadata. */
  email?: string;
  /** Resolved GitHub username derived from Git author metadata when available. */
  githubUsername?: string;
  /** Deterministic profile avatar URL derived from Git/GitHub metadata. */
  avatarUrl?: string;
  /** Short initials for avatar badge. */
  initials: string;
  /** Total commits authored. */
  commits: number;
  /** Lines added. */
  additions: number;
  /** Lines deleted. */
  deletions: number;
  /** Primary module touched. */
  topModule: string;
}

/** Weekly or monthly commit volume point for Insights charts. */
export interface CommitActivityPoint {
  /** Period label (e.g. "W1", "W2"). */
  label: string;
  /** Number of commits in this period. */
  commits: number;
  /** Number of merges in this period. */
  merges: number;
}

/** Frequently modified file hotspot for Insights. */
export interface HotspotFile {
  /** Repository-relative file path. */
  path: string;
  /** Number of commits touching this file. */
  churnCommits: number;
  /** Distinct authors who modified this file. */
  authors: number;
  /** Total lines in file. */
  lines: number;
}

/** Language distribution slice for Insights. */
export interface LanguageBreakdown {
  /** Language name. */
  name: string;
  /** Percentage of codebase (0-100). */
  percentage: number;
  /** File count in this language. */
  files: number;
  /** Accent color token. */
  color: "violet" | "cyan" | "amber" | "emerald";
}

/** Message in the Ask the Repo AI conversation. */
export interface ChatMessage {
  /** Unique message identifier. */
  id: string;
  /** Sender role. */
  role: "user" | "assistant";
  /** Plain-text or structured response content. */
  content: string;
  /** Timestamp string. */
  timestamp: string;
  /** Grounded citations backing assistant claims. */
  citations?: Citation[];
}

/** Sample repository option shown on the landing page. */
export interface SampleRepo {
  /** Full "owner/name" identifier. */
  fullName: string;
  /** Canonical GitHub URL. */
  url: string;
  /** Short description. */
  description: string;
  /** Primary language label. */
  language: string;
}

/** Category of a deterministically detected missing or broken file reference. */
export type MissingFileCategory =
  | "deleted_from_git"
  | "broken_import"
  | "missing_standard_file";

/** Single missing file, deleted file, or unresolved relative import entry. */
export interface MissingFileItem {
  /** Deterministic unique identifier. */
  id: string;
  /** Detection category. */
  category: MissingFileCategory;
  /** Repository-relative file path (or unresolved target path). */
  path: string;
  /** Full 40-char commit hash where the file last existed or was deleted (when applicable). */
  commitHash?: string;
  /** Short 7-char commit hash for compact UI display. */
  shortHash?: string;
  /** Author name associated with the last known commit. */
  author?: string;
  /** ISO 8601 date of the commit. */
  date?: string;
  /** Source file that contains the unresolved relative import. */
  importedFrom?: string;
  /** Raw import specifier string (e.g. "./missingHelper"). */
  specifier?: string;
  /** Factual deterministic explanation of why this entry is flagged. */
  reason: string;
}

/** Hierarchical file/folder node for deterministic tree previews. */
export interface FileTreeNode {
  /** Base file or directory name. */
  name: string;
  /** Repository-relative path. */
  path: string;
  /** Node kind. */
  type: "dir" | "file";
  /** Child nodes when type is "dir". */
  children?: FileTreeNode[];
}

/** Aggregated deterministic missing-files and file-structure report. */
export interface MissingFilesReport {
  /** Files present in previous Git commits but absent from HEAD. */
  deletedFiles: MissingFileItem[];
  /** Local relative imports whose target path does not exist in HEAD. */
  brokenImports: MissingFileItem[];
  /** Expected standard repository files absent from root (e.g. README.md, .gitignore, LICENSE). */
  missingStandardFiles: MissingFileItem[];
  /** Combined ordered list across all categories. */
  items: MissingFileItem[];
  /** Total tracked files on the default branch. */
  totalTrackedFiles: number;
  /** Total distinct folders on the default branch. */
  totalFolders: number;
  /** Compact sample of top-level paths/folders for the File Structure preview. */
  samplePaths: string[];
  /** Deterministic hierarchical directory tree (depth-capped for fast UI). */
  tree?: FileTreeNode[];
}

/** Broken import summary grouped by source module for the Architecture Diagram. */
export interface BrokenModuleEdge {
  /** Source module ID (if mapped) or directory prefix. */
  sourceId: string;
  /** Source module display name. */
  from: string;
  /** Unresolved import specifier or target path. */
  specifier: string;
  /** Number of unresolved references. */
  count: number;
  /** Example "sourceFile -> specifier" pairs. */
  exampleFiles: string[];
}
