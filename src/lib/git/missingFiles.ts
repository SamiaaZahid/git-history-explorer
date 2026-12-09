import fs from "node:fs";
import path from "node:path";
import git from "isomorphic-git";
import { parseJsTsImports, parsePythonImports } from "@/lib/modules/parsers";
import type {
  BrokenModuleEdge,
  Commit,
  FileTreeNode,
  MissingFileItem,
  MissingFilesReport,
  Module,
} from "@/lib/types";

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".turbo",
  ".vercel",
  "dist",
  "build",
  "out",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  "vendor",
  ".cache",
  "coverage",
]);

const JS_TS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];
const RESOLVE_EXTS = [
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".md",
  ".mdx",
];

const MAX_COMMITS_TO_SCAN_DELETIONS = 100;

function isProbablyBinary(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 512));
  for (const b of sample) {
    if (b === 0) return true;
  }
  return false;
}

async function resolveBranchRef(
  repoDir: string,
  defaultBranch: string
): Promise<string> {
  const candidates = [
    defaultBranch,
    `refs/heads/${defaultBranch}`,
    `refs/remotes/origin/${defaultBranch}`,
    "HEAD",
    "main",
    "refs/heads/main",
    "master",
    "refs/heads/master",
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      await git.resolveRef({ fs, dir: repoDir, ref: candidate });
      return candidate;
    } catch {
      // Try next candidate
    }
  }
  return "HEAD";
}

function resolveRelativeJsTsCandidate(
  fromFile: string,
  specifier: string,
  headFiles: Set<string>
): { resolved: string | null; expectedPath: string } {
  const cleanSpec = specifier.split(/[?#]/)[0];
  const baseDir = path.posix.dirname(fromFile);
  const joined = path.posix.normalize(path.posix.join(baseDir, cleanSpec));

  const candidates = [joined];

  // Handle ESM TypeScript imports where ".js" points to ".ts"/".tsx"
  if (cleanSpec.endsWith(".js") || cleanSpec.endsWith(".mjs") || cleanSpec.endsWith(".cjs")) {
    const stem = joined.replace(/\.(mjs|cjs|js)$/, "");
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`);
  }

  for (const ext of RESOLVE_EXTS) {
    candidates.push(`${joined}${ext}`);
  }
  for (const ext of JS_TS_EXTS) {
    candidates.push(path.posix.join(joined, `index${ext}`));
  }

  for (const candidate of candidates) {
    if (headFiles.has(candidate)) {
      return { resolved: candidate, expectedPath: joined };
    }
  }

  return { resolved: null, expectedPath: joined };
}

function resolveRelativePythonCandidate(
  fromFile: string,
  specifier: string,
  leadingDots: number,
  headFiles: Set<string>
): { resolved: string | null; expectedPath: string } {
  let baseDir = path.posix.dirname(fromFile);
  for (let i = 1; i < leadingDots; i += 1) {
    baseDir = path.posix.dirname(baseDir);
  }
  const relParts = specifier ? specifier.split(".") : [];
  const joined = path.posix.normalize(path.posix.join(baseDir, ...relParts));

  const candidates = [
    `${joined}.py`,
    path.posix.join(joined, "__init__.py"),
    joined,
  ];
  for (const candidate of candidates) {
    if (headFiles.has(candidate)) {
      return { resolved: candidate, expectedPath: `${joined}.py` };
    }
  }
  return { resolved: null, expectedPath: `${joined}.py` };
}

function checkMissingStandardFiles(headFiles: Set<string>): MissingFileItem[] {
  const rootLower = new Set<string>();
  for (const filepath of headFiles) {
    if (!filepath.includes("/")) {
      rootLower.add(filepath.toLowerCase());
    }
  }

  const missing: MissingFileItem[] = [];

  const hasReadme =
    rootLower.has("readme.md") ||
    rootLower.has("readme.mdx") ||
    rootLower.has("readme.txt") ||
    rootLower.has("readme.rst") ||
    rootLower.has("readme");
  if (!hasReadme) {
    missing.push({
      id: "std-readme",
      category: "missing_standard_file",
      path: "README.md",
      reason: "Standard repository file README.md is missing from the root directory.",
    });
  }

  if (!rootLower.has(".gitignore")) {
    missing.push({
      id: "std-gitignore",
      category: "missing_standard_file",
      path: ".gitignore",
      reason: "Standard repository file .gitignore is missing from the root directory.",
    });
  }

  const hasLicense =
    rootLower.has("license") ||
    rootLower.has("license.md") ||
    rootLower.has("license.txt") ||
    rootLower.has("copying") ||
    rootLower.has("copying.md");
  if (!hasLicense) {
    missing.push({
      id: "std-license",
      category: "missing_standard_file",
      path: "LICENSE",
      reason: "Standard repository file LICENSE is missing from the root directory.",
    });
  }

  return missing;
}

function buildFileTree(headFiles: Set<string>, maxDepth = 3): FileTreeNode[] {
  interface MutableNode {
    name: string;
    path: string;
    type: "dir" | "file";
    childrenMap?: Map<string, MutableNode>;
  }

  const root = new Map<string, MutableNode>();

  for (const filepath of headFiles) {
    const parts = filepath.split("/").filter(Boolean);
    if (parts.length === 0) continue;

    let currentMap = root;
    for (let i = 0; i < Math.min(parts.length, maxDepth); i += 1) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const nodePath = parts.slice(0, i + 1).join("/");
      const nodeType: "dir" | "file" = isLast ? "file" : "dir";

      let node = currentMap.get(part);
      if (!node) {
        node = {
          name: part,
          path: nodePath,
          type: nodeType,
          childrenMap: nodeType === "dir" ? new Map() : undefined,
        };
        currentMap.set(part, node);
      } else if (nodeType === "dir" && !node.childrenMap) {
        node.type = "dir";
        node.childrenMap = new Map();
      }

      if (node.type === "dir" && node.childrenMap) {
        currentMap = node.childrenMap;
      } else {
        break;
      }
    }
  }

  const finalize = (map: Map<string, MutableNode>): FileTreeNode[] =>
    Array.from(map.values())
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 60)
      .map((n) => ({
        name: n.name,
        path: n.path,
        type: n.type,
        children: n.childrenMap ? finalize(n.childrenMap) : undefined,
      }));

  return finalize(root);
}

async function detectDeletedFilesFromHistory(
  repoDir: string,
  commits: Commit[],
  headFiles: Set<string>
): Promise<MissingFileItem[]> {
  const deletedByPath = new Map<string, MissingFileItem>();
  const scanCommits = commits.slice(0, MAX_COMMITS_TO_SCAN_DELETIONS);

  for (const commit of scanCommits) {
    const parentSha = commit.parents[0];
    if (!parentSha) continue;

    try {
      await git.walk({
        fs,
        dir: repoDir,
        trees: [git.TREE({ ref: parentSha }), git.TREE({ ref: commit.hash })],
        map: async (filepath, [before, after]) => {
          if (filepath === ".") return;
          const baseName = path.posix.basename(filepath);
          if (IGNORED_DIRS.has(baseName)) return null;

          const beforeType = before ? await before.type() : null;
          const afterType = after ? await after.type() : null;

          if (beforeType === "blob" && !afterType) {
            if (!headFiles.has(filepath) && !deletedByPath.has(filepath)) {
              deletedByPath.set(filepath, {
                id: `deleted-${filepath}`,
                category: "deleted_from_git",
                path: filepath,
                commitHash: commit.hash,
                shortHash: commit.shortHash,
                author: commit.author,
                date: commit.date,
                reason: `Deleted in commit ${commit.shortHash} by ${commit.author}; absent from HEAD.`,
              });
            }
          }
          return undefined;
        },
      });
    } catch {
      // Skip commit if shallow clone does not have parent tree locally
    }
  }

  return Array.from(deletedByPath.values());
}

/**
 * Deterministically detects deleted files from Git history, broken local relative imports,
 * and missing standard repository files using real Git trees and source AST/regex parsing.
 */
export async function detectMissingFiles(
  repoDir: string,
  defaultBranch: string,
  commits: Commit[],
  modules: Module[] = []
): Promise<{
  report: MissingFilesReport;
  brokenEdges: BrokenModuleEdge[];
}> {
  if (!fs.existsSync(repoDir)) {
    return {
      report: {
        deletedFiles: [],
        brokenImports: [],
        missingStandardFiles: [],
        items: [],
        totalTrackedFiles: 0,
        totalFolders: 0,
        samplePaths: [],
      },
      brokenEdges: [],
    };
  }

  const ref = await resolveBranchRef(repoDir, defaultBranch);
  const headFiles = new Set<string>();
  const headTextContents = new Map<string, string>();
  const folders = new Set<string>();
  const topLevelEntries = new Set<string>();

  const blobTasks: Array<{
    filepath: string;
    entry: { content: () => Promise<Uint8Array | void> };
  }> = [];

  await git.walk({
    fs,
    dir: repoDir,
    trees: [git.TREE({ ref })],
    map: async (filepath, [entry]) => {
      if (filepath === ".") return;
      const baseName = path.posix.basename(filepath);
      if (IGNORED_DIRS.has(baseName)) return null;
      if (!entry) return;

      const type = await entry.type();
      if (type === "tree") {
        folders.add(filepath);
        if (!filepath.includes("/")) {
          topLevelEntries.add(`${filepath}/`);
        }
        return undefined;
      }
      if (type === "blob") {
        headFiles.add(filepath);
        const dir = path.posix.dirname(filepath);
        if (dir !== ".") {
          folders.add(dir);
        } else {
          topLevelEntries.add(filepath);
        }

        const ext = path.posix.extname(filepath).toLowerCase();
        if (JS_TS_EXTS.includes(ext) || ext === ".py") {
          blobTasks.push({ filepath, entry });
        }
      }
      return undefined;
    },
  });

  const decoder = new TextDecoder("utf-8", { fatal: false });
  for (const item of blobTasks) {
    const bytes = await item.entry.content();
    if (!bytes || isProbablyBinary(bytes)) continue;
    headTextContents.set(item.filepath, decoder.decode(bytes));
  }

  const brokenImports: MissingFileItem[] = [];
  const brokenEdgeAcc = new Map<
    string,
    {
      sourceId: string;
      from: string;
      specifier: string;
      count: number;
      exampleFiles: Set<string>;
    }
  >();

  const findModuleForFile = (filepath: string): { id: string; name: string } => {
    const matched = modules
      .filter((m) => m.path !== "." && filepath.startsWith(`${m.path}/`))
      .sort((a, b) => b.path.length - a.path.length)[0];
    if (matched) return { id: matched.id, name: matched.name };
    const topFolder = filepath.includes("/") ? filepath.split("/")[0] : "root";
    return { id: topFolder, name: topFolder };
  };

  for (const [filepath, content] of headTextContents.entries()) {
    const ext = path.posix.extname(filepath).toLowerCase();

    if (JS_TS_EXTS.includes(ext)) {
      const imports = parseJsTsImports(filepath, content);
      for (const imp of imports) {
        if (!imp.specifier.startsWith("./") && !imp.specifier.startsWith("../")) {
          continue;
        }
        const { resolved, expectedPath } = resolveRelativeJsTsCandidate(
          filepath,
          imp.specifier,
          headFiles
        );
        if (!resolved) {
          brokenImports.push({
            id: `broken-${filepath}-${imp.specifier}`,
            category: "broken_import",
            path: expectedPath,
            importedFrom: filepath,
            specifier: imp.specifier,
            reason: `Unresolved local import "${imp.specifier}" referenced in ${filepath}.`,
          });

          const mod = findModuleForFile(filepath);
          const edgeKey = `${mod.id}->${imp.specifier}`;
          const existing = brokenEdgeAcc.get(edgeKey);
          if (existing) {
            existing.count += 1;
            if (existing.exampleFiles.size < 4) {
              existing.exampleFiles.add(`${filepath} -> ${imp.specifier}`);
            }
          } else {
            brokenEdgeAcc.set(edgeKey, {
              sourceId: mod.id,
              from: mod.name,
              specifier: imp.specifier,
              count: 1,
              exampleFiles: new Set([`${filepath} -> ${imp.specifier}`]),
            });
          }
        }
      }
    } else if (ext === ".py") {
      const imports = parsePythonImports(content);
      for (const imp of imports) {
        if ((imp.leadingDots ?? 0) <= 0) continue;
        const { resolved, expectedPath } = resolveRelativePythonCandidate(
          filepath,
          imp.specifier,
          imp.leadingDots ?? 1,
          headFiles
        );
        if (!resolved) {
          const rawSpec = `${".".repeat(imp.leadingDots ?? 1)}${imp.specifier}`;
          brokenImports.push({
            id: `broken-${filepath}-${rawSpec}`,
            category: "broken_import",
            path: expectedPath,
            importedFrom: filepath,
            specifier: rawSpec,
            reason: `Unresolved relative Python import "${rawSpec}" in ${filepath}.`,
          });

          const mod = findModuleForFile(filepath);
          const edgeKey = `${mod.id}->${rawSpec}`;
          const existing = brokenEdgeAcc.get(edgeKey);
          if (existing) {
            existing.count += 1;
            if (existing.exampleFiles.size < 4) {
              existing.exampleFiles.add(`${filepath} -> ${rawSpec}`);
            }
          } else {
            brokenEdgeAcc.set(edgeKey, {
              sourceId: mod.id,
              from: mod.name,
              specifier: rawSpec,
              count: 1,
              exampleFiles: new Set([`${filepath} -> ${rawSpec}`]),
            });
          }
        }
      }
    }
  }

  const deletedFiles = await detectDeletedFilesFromHistory(
    repoDir,
    commits,
    headFiles
  );
  const missingStandardFiles = checkMissingStandardFiles(headFiles);

  const items: MissingFileItem[] = [
    ...deletedFiles,
    ...brokenImports,
    ...missingStandardFiles,
  ];

  const samplePaths = Array.from(topLevelEntries)
    .sort((a, b) => {
      const aDir = a.endsWith("/");
      const bDir = b.endsWith("/");
      if (aDir !== bDir) return aDir ? -1 : 1;
      return a.localeCompare(b);
    })
    .slice(0, 14);

  const brokenEdges: BrokenModuleEdge[] = Array.from(brokenEdgeAcc.values()).map(
    (e) => ({
      sourceId: e.sourceId,
      from: e.from,
      specifier: e.specifier,
      count: e.count,
      exampleFiles: Array.from(e.exampleFiles),
    })
  );

  const tree = buildFileTree(headFiles);

  return {
    report: {
      deletedFiles,
      brokenImports,
      missingStandardFiles,
      items,
      totalTrackedFiles: headFiles.size,
      totalFolders: folders.size,
      samplePaths,
      tree,
    },
    brokenEdges,
  };
}
