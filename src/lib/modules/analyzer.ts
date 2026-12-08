import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import git from "isomorphic-git";
import {
  completeChat,
  getLlmConfig,
  isLlmConfigured,
  readAiCache,
  writeAiCache,
} from "@/lib/ai/llm";
import {
  readModuleSnapshotFromDb,
  saveModuleSnapshotToDb,
} from "@/lib/db/neon";
import { getReposCacheRoot } from "@/lib/cache/paths";
import type { Commit, Dependency, Module } from "@/lib/types";
import {
  parseJavaImports,
  parseJavaPackage,
  parseJsTsImports,
  parsePythonImports,
} from "./parsers";

export interface ModuleFileInfo {
  /** Repository-relative file path. */
  path: string;
  /** Detected programming language. */
  language: string;
  /** Line count of the file. */
  lines: number;
}

export interface ModuleAnalysisResult {
  defaultBranch: string;
  headSha: string;
  analyzedAt: string;
  modules: Module[];
  dependencies: Dependency[];
  /** Map from module ID to its files on the default branch. */
  moduleFiles: Record<string, ModuleFileInfo[]>;
}

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".turbo",
  ".vercel",
  ".parcel-cache",
  ".pytest_cache",
  ".mypy_cache",
  "dist",
  "build",
  "out",
  "target",
  "storybook-static",
  "__pycache__",
  ".venv",
  "venv",
  "vendor",
  ".cache",
  "coverage",
  "tmp",
  "logs",
]);

const JS_TS_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

const EXTENSION_LANGUAGES: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".py": "Python",
  ".java": "Java",
  ".go": "Go",
  ".rs": "Rust",
  ".rb": "Ruby",
  ".php": "PHP",
  ".cs": "C#",
  ".c": "C",
  ".cpp": "C++",
  ".cc": "C++",
  ".h": "C/C++",
  ".hpp": "C++",
  ".swift": "Swift",
  ".kt": "Kotlin",
  ".css": "CSS",
  ".scss": "SCSS",
  ".html": "HTML",
  ".json": "JSON",
  ".md": "Markdown",
  ".yml": "YAML",
  ".yaml": "YAML",
  ".sh": "Shell",
};

const CODE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".java",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".cs",
  ".c",
  ".cpp",
  ".cc",
  ".h",
  ".hpp",
  ".swift",
  ".kt",
  ".sh",
]);

function isProbablyBinary(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 512));
  for (const b of sample) {
    if (b === 0) return true;
  }
  return false;
}

function detectLanguage(filepath: string): string {
  const ext = path.posix.extname(filepath).toLowerCase();
  return EXTENSION_LANGUAGES[ext] ?? "Other";
}

function isJsTsFile(filepath: string): boolean {
  const ext = path.posix.extname(filepath).toLowerCase();
  return JS_TS_EXTENSIONS.includes(ext);
}

function countLines(content: string): number {
  if (!content) return 0;
  return content.split(/\r?\n/).length;
}

function stripJsonComments(raw: string): string {
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,\s*([}\]])/g, "$1");
}

async function resolveDefaultBranchRef(
  repoDir: string,
  defaultBranch: string
): Promise<{ ref: string; sha: string }> {
  const candidates = [
    defaultBranch,
    `refs/heads/${defaultBranch}`,
    `refs/remotes/origin/${defaultBranch}`,
    "main",
    "refs/heads/main",
    "refs/remotes/origin/main",
    "master",
    "refs/heads/master",
    "refs/remotes/origin/master",
    "develop",
    "refs/heads/develop",
    "refs/remotes/origin/develop",
    "HEAD",
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const sha = await git.resolveRef({ fs, dir: repoDir, ref: candidate });
      return { ref: candidate, sha };
    } catch {
      // Try next candidate.
    }
  }
  throw new Error(`Unable to resolve default branch "${defaultBranch}"`);
}

interface TreeFileEntry {
  filepath: string;
  content: string;
  lines: number;
  language: string;
}

async function readDefaultBranchFiles(
  repoDir: string,
  ref: string
): Promise<TreeFileEntry[]> {
  const entries: Array<{
    filepath: string;
    blob: { content: () => Promise<Uint8Array | void> };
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
      if (type === "tree") return undefined;
      if (type === "blob") {
        entries.push({ filepath, blob: entry });
      }
      return undefined;
    },
  });

  entries.sort((a, b) => a.filepath.localeCompare(b.filepath));

  const decoder = new TextDecoder("utf-8", { fatal: false });
  const files: TreeFileEntry[] = [];

  for (const item of entries) {
    const bytes = await item.blob.content();
    if (!bytes || isProbablyBinary(bytes)) continue;
    const content = decoder.decode(bytes);
    files.push({
      filepath: item.filepath,
      content,
      lines: countLines(content),
      language: detectLanguage(item.filepath),
    });
  }

  return files;
}

interface TsConfigPaths {
  baseUrl: string;
  paths: Array<{ prefix: string; suffix: string; targets: string[] }>;
}

function parseTsConfig(filesByPath: Map<string, TreeFileEntry>): TsConfigPaths {
  const empty: TsConfigPaths = { baseUrl: "", paths: [] };
  const rawFile =
    filesByPath.get("tsconfig.json") ?? filesByPath.get("jsconfig.json");
  if (!rawFile) return empty;

  try {
    const parsed = JSON.parse(stripJsonComments(rawFile.content)) as {
      compilerOptions?: {
        baseUrl?: string;
        paths?: Record<string, string[]>;
      };
    };
    const baseUrl = (parsed.compilerOptions?.baseUrl ?? "")
      .replace(/^\.\//, "")
      .replace(/\/$/, "");
    const rawPaths = parsed.compilerOptions?.paths ?? {};
    const paths: TsConfigPaths["paths"] = [];

    for (const [pattern, targets] of Object.entries(rawPaths)) {
      if (!Array.isArray(targets) || targets.length === 0) continue;
      const starIdx = pattern.indexOf("*");
      const prefix = starIdx >= 0 ? pattern.slice(0, starIdx) : pattern;
      const suffix = starIdx >= 0 ? pattern.slice(starIdx + 1) : "";
      paths.push({ prefix, suffix, targets });
    }

    return { baseUrl, paths };
  } catch {
    return empty;
  }
}

function detectWorkspaceRoots(
  files: TreeFileEntry[],
  filesByPath: Map<string, TreeFileEntry>
): Set<string> {
  const workspaceRoots = new Set<string>();

  // Check root package.json workspaces
  const rootPkg = filesByPath.get("package.json");
  if (rootPkg) {
    try {
      const pkg = JSON.parse(rootPkg.content) as {
        workspaces?: string[] | { packages?: string[] };
      };
      const patterns = Array.isArray(pkg.workspaces)
        ? pkg.workspaces
        : Array.isArray(pkg.workspaces?.packages)
          ? pkg.workspaces.packages
          : [];
      for (const pat of patterns) {
        const clean = pat.replace(/\/\*$/, "").replace(/^\.\//, "");
        if (clean) workspaceRoots.add(clean);
      }
    } catch {
      // Ignore malformed package.json
    }
  }

  // Also detect conventional packages/* and apps/* monorepo directories
  for (const dir of ["packages", "apps"]) {
    const hasSubdirs = files.some((f) => {
      const parts = f.filepath.split("/");
      return parts.length >= 3 && parts[0] === dir;
    });
    if (hasSubdirs) {
      workspaceRoots.add(dir);
    }
  }

  return workspaceRoots;
}

function assignModuleKey(
  filepath: string,
  workspaceRoots: Set<string>,
  hasSrcSubdirs: boolean
): string {
  const parts = filepath.split("/");
  if (parts.length === 1) {
    return "(root)";
  }

  const top = parts[0];
  if (workspaceRoots.has(top) && parts.length >= 3) {
    return `${top}/${parts[1]}`;
  }

  if (top === "src" && hasSrcSubdirs) {
    return parts.length >= 3 ? `src/${parts[1]}` : "src";
  }

  return top;
}

function inferLayer(moduleName: string): Module["layer"] {
  const lower = moduleName.toLowerCase();
  if (
    /(^|\/)(app|pages|routes|api|cli|cmd|bin|web|ui|components|views|pages)$/.test(
      lower
    ) ||
    lower.startsWith("apps/")
  ) {
    return "entry";
  }
  if (
    /(^|\/)(infra|config|db|database|cache|storage|scripts|test|tests|__tests__|spec|docs|utils|shared|types|common)$/.test(
      lower
    )
  ) {
    return "infra";
  }
  return "core";
}

function makeModuleId(name: string, usedIds: Set<string>): string {
  const base =
    name === "(root)"
      ? "mod-root"
      : `mod-${name
          .replace(/[^a-zA-Z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .toLowerCase()}`;
  let candidate = base || "mod-item";
  let counter = 2;
  while (usedIds.has(candidate)) {
    candidate = `${base}-${counter}`;
    counter++;
  }
  usedIds.add(candidate);
  return candidate;
}

function probeFileCandidates(
  basePath: string,
  extensions: string[],
  filesByPath: Map<string, TreeFileEntry>
): string | null {
  const normalized = path.posix.normalize(basePath).replace(/^\.\//, "");
  if (filesByPath.has(normalized)) return normalized;

  for (const ext of extensions) {
    if (filesByPath.has(`${normalized}${ext}`)) {
      return `${normalized}${ext}`;
    }
  }

  for (const ext of extensions) {
    if (filesByPath.has(`${normalized}/index${ext}`)) {
      return `${normalized}/index${ext}`;
    }
  }

  return null;
}

function resolveJsTsImport(
  fromFile: string,
  specifier: string,
  filesByPath: Map<string, TreeFileEntry>,
  tsConfig: TsConfigPaths,
  workspacePackageDirs: Map<string, string>
): string | null {
  // 1. Relative import
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const dir = path.posix.dirname(fromFile);
    const joined = dir === "." ? specifier : path.posix.join(dir, specifier);
    return probeFileCandidates(joined, JS_TS_EXTENSIONS, filesByPath);
  }

  // 2. Workspace package name (exact or subpath)
  for (const [pkgName, pkgDir] of workspacePackageDirs.entries()) {
    if (specifier === pkgName) {
      return (
        probeFileCandidates(
          path.posix.join(pkgDir, "src/index"),
          JS_TS_EXTENSIONS,
          filesByPath
        ) ??
        probeFileCandidates(
          path.posix.join(pkgDir, "index"),
          JS_TS_EXTENSIONS,
          filesByPath
        ) ??
        `${pkgDir}/package.json`
      );
    }
    if (specifier.startsWith(`${pkgName}/`)) {
      const sub = specifier.slice(pkgName.length + 1);
      return (
        probeFileCandidates(
          path.posix.join(pkgDir, sub),
          JS_TS_EXTENSIONS,
          filesByPath
        ) ??
        probeFileCandidates(
          path.posix.join(pkgDir, "src", sub),
          JS_TS_EXTENSIONS,
          filesByPath
        )
      );
    }
  }

  // 3. tsconfig.json paths
  for (const rule of tsConfig.paths) {
    if (
      specifier.startsWith(rule.prefix) &&
      specifier.endsWith(rule.suffix) &&
      specifier.length >= rule.prefix.length + rule.suffix.length
    ) {
      const wildcardMatch = specifier.slice(
        rule.prefix.length,
        specifier.length - rule.suffix.length
      );
      for (const targetPattern of rule.targets) {
        const replaced = targetPattern.replace("*", wildcardMatch);
        const full = tsConfig.baseUrl
          ? path.posix.join(tsConfig.baseUrl, replaced)
          : replaced;
        const resolved = probeFileCandidates(
          full,
          JS_TS_EXTENSIONS,
          filesByPath
        );
        if (resolved) return resolved;
      }
    }
  }

  // 4. tsconfig.json baseUrl
  if (tsConfig.baseUrl) {
    const full = path.posix.join(tsConfig.baseUrl, specifier);
    const resolved = probeFileCandidates(full, JS_TS_EXTENSIONS, filesByPath);
    if (resolved) return resolved;
  }

  return null;
}

function resolvePythonImport(
  fromFile: string,
  specifier: string,
  leadingDots: number,
  filesByPath: Map<string, TreeFileEntry>,
  hasSrc: boolean
): string | null {
  const probePy = (candidate: string): string | null => {
    const norm = path.posix.normalize(candidate).replace(/^\.\//, "");
    if (filesByPath.has(`${norm}.py`)) return `${norm}.py`;
    if (filesByPath.has(`${norm}/__init__.py`)) return `${norm}/__init__.py`;
    return null;
  };

  if (leadingDots > 0) {
    let baseDir = path.posix.dirname(fromFile);
    for (let i = 1; i < leadingDots; i++) {
      baseDir = path.posix.dirname(baseDir);
    }
    const modParts = specifier ? specifier.split(".") : [];
    const target =
      baseDir === "."
        ? modParts.join("/")
        : path.posix.join(baseDir, ...modParts);
    return probePy(target);
  }

  const modPath = specifier.replace(/\./g, "/");
  const direct = probePy(modPath);
  if (direct) return direct;

  if (hasSrc) {
    const underSrc = probePy(`src/${modPath}`);
    if (underSrc) return underSrc;
  }

  // Also try parent module if `from pkg.mod import submod`
  const parts = modPath.split("/");
  if (parts.length > 1) {
    const parent = parts.slice(0, -1).join("/");
    return probePy(parent) ?? (hasSrc ? probePy(`src/${parent}`) : null);
  }

  return null;
}

const inFlightModuleAnalyses = new Map<string, Promise<ModuleAnalysisResult>>();

/**
 * Analyzes modules and real source-code import dependencies on the repository's default branch.
 * Structure is derived strictly from real folder organization and parsed imports—never from AI.
 */
const moduleMemoryCache = new Map<string, ModuleAnalysisResult>();
const MAX_MODULE_CACHE_ENTRIES = 12;

function setModuleMemoryCache(key: string, value: ModuleAnalysisResult): void {
  if (moduleMemoryCache.size >= MAX_MODULE_CACHE_ENTRIES) {
    const oldestKey = moduleMemoryCache.keys().next().value;
    if (oldestKey) moduleMemoryCache.delete(oldestKey);
  }
  moduleMemoryCache.set(key, value);
}

export async function analyzeRepositoryModules(
  repoDir: string,
  defaultBranch: string,
  commits: Commit[] = [],
  cacheKey?: string
): Promise<ModuleAnalysisResult> {
  const { ref, sha: headSha } = await resolveDefaultBranchRef(
    repoDir,
    defaultBranch
  );

  const flightKey = `${cacheKey ?? repoDir}:${defaultBranch}:${headSha}`;
  const memCached = moduleMemoryCache.get(flightKey);
  if (memCached) {
    return memCached;
  }

  const existingFlight = inFlightModuleAnalyses.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const work = runModuleAnalysis(
    repoDir,
    defaultBranch,
    ref,
    headSha,
    commits,
    cacheKey
  )
    .then((res) => {
      setModuleMemoryCache(flightKey, res);
      return res;
    })
    .finally(() => {
      inFlightModuleAnalyses.delete(flightKey);
    });

  inFlightModuleAnalyses.set(flightKey, work);
  return work;
}

async function runModuleAnalysis(
  repoDir: string,
  defaultBranch: string,
  ref: string,
  headSha: string,
  commits: Commit[] = [],
  cacheKey?: string
): Promise<ModuleAnalysisResult> {

  // Check disk cache and optional Neon DB cache if cacheKey is provided
  const cachePath = cacheKey
    ? path.join(getReposCacheRoot(), cacheKey, "modules.json")
    : null;
  if (cachePath) {
    try {
      const raw = await fsp.readFile(cachePath, "utf8");
      const cached = JSON.parse(raw) as ModuleAnalysisResult;
      if (cached.headSha === headSha && Array.isArray(cached.modules)) {
        return cached;
      }
    } catch {
      // Disk cache miss; try optional DB snapshot
    }
    if (cacheKey) {
      const dbSnapshot = await readModuleSnapshotFromDb(cacheKey, headSha);
      if (dbSnapshot && Array.isArray(dbSnapshot.modules)) {
        return dbSnapshot;
      }
    }
  }

  const files = await readDefaultBranchFiles(repoDir, ref);
  const filesByPath = new Map<string, TreeFileEntry>();
  for (const f of files) {
    filesByPath.set(f.filepath, f);
  }

  const workspaceRoots = detectWorkspaceRoots(files, filesByPath);
  const hasSrcSubdirs = files.some((f) => {
    const parts = f.filepath.split("/");
    return parts.length >= 3 && parts[0] === "src";
  });

  // Group files into modules
  const groupedFiles = new Map<string, TreeFileEntry[]>();
  for (const file of files) {
    const key = assignModuleKey(file.filepath, workspaceRoots, hasSrcSubdirs);
    // Only include (root) module if it has actual code files
    if (key === "(root)") {
      const ext = path.posix.extname(file.filepath).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext)) continue;
    }
    const list = groupedFiles.get(key) ?? [];
    list.push(file);
    groupedFiles.set(key, list);
  }

  // Fallback for completely flat non-code repos
  if (groupedFiles.size === 0 && files.length > 0) {
    groupedFiles.set("(root)", files);
  }

  const usedIds = new Set<string>();
  const moduleNameToObj = new Map<string, Module>();
  const fileToModuleId = new Map<string, string>();
  const moduleFiles: Record<string, ModuleFileInfo[]> = {};

  // Build Module[] sorted deterministically by name
  const sortedNames = Array.from(groupedFiles.keys()).sort((a, b) =>
    a.localeCompare(b)
  );

  for (const modName of sortedNames) {
    const modFileList = groupedFiles.get(modName) ?? [];
    const id = makeModuleId(modName, usedIds);

    const langCounts = new Map<string, number>();
    let linesOfCode = 0;
    const infos: ModuleFileInfo[] = [];

    for (const f of modFileList) {
      linesOfCode += f.lines;
      if (f.language !== "Other" && f.language !== "JSON" && f.language !== "Markdown") {
        langCounts.set(f.language, (langCounts.get(f.language) ?? 0) + 1);
      }
      fileToModuleId.set(f.filepath, id);
      infos.push({
        path: f.filepath,
        language: f.language,
        lines: f.lines,
      });
    }

    let primaryLang = "Mixed";
    let bestCount = 0;
    for (const [lang, count] of langCounts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        primaryLang = lang;
      }
    }
    if (bestCount === 0 && modFileList[0]) {
      primaryLang = modFileList[0].language;
    }

    // Count recent commits touching this module
    const prefix = modName === "(root)" ? "" : `${modName}/`;
    let commitCount = 0;
    for (const c of commits) {
      const touched = (c.files ?? []).some((fp) =>
        modName === "(root)" ? !fp.includes("/") : fp.startsWith(prefix)
      );
      if (touched) commitCount++;
    }

    const mod: Module = {
      id,
      name: modName,
      path: modName === "(root)" ? "." : modName,
      description: `Contains ${modFileList.length} file(s) (${linesOfCode.toLocaleString("en-US")} lines) in ${primaryLang}.`,
      layer: inferLayer(modName),
      fileCount: modFileList.length,
      linesOfCode,
      commitCount,
      language: primaryLang,
    };

    moduleNameToObj.set(modName, mod);
    moduleFiles[id] = infos;
  }

  // Build workspace package name -> directory map
  const workspacePackageDirs = new Map<string, string>();
  for (const modName of sortedNames) {
    if (modName === "(root)") continue;
    const pkgFile = filesByPath.get(`${modName}/package.json`);
    if (pkgFile) {
      try {
        const parsed = JSON.parse(pkgFile.content) as { name?: string };
        if (parsed.name) {
          workspacePackageDirs.set(parsed.name, modName);
        }
      } catch {
        // Ignore invalid package.json
      }
    }
  }

  // Build Java package/class -> filepath map
  const javaSymbolToFile = new Map<string, string>();
  const javaPackageToFiles = new Map<string, string[]>();
  for (const file of files) {
    if (!file.filepath.endsWith(".java")) continue;
    const pkg = parseJavaPackage(file.content);
    const className = path.posix.basename(file.filepath, ".java");
    if (pkg) {
      javaSymbolToFile.set(`${pkg}.${className}`, file.filepath);
      const list = javaPackageToFiles.get(pkg) ?? [];
      list.push(file.filepath);
      javaPackageToFiles.set(pkg, list);
    }
  }

  const tsConfig = parseTsConfig(filesByPath);
  const hasSrc = files.some((f) => f.filepath.startsWith("src/"));

  // Parse imports and aggregate inter-module dependencies
  interface EdgeAccumulator {
    sourceId: string;
    targetId: string;
    importCount: number;
    exampleFiles: Set<string>;
    symbols: Set<string>;
  }
  const edgeMap = new Map<string, EdgeAccumulator>();

  function recordEdge(
    fromFile: string,
    targetFile: string,
    symbols: string[]
  ): void {
    const sourceId = fileToModuleId.get(fromFile);
    const targetId = fileToModuleId.get(targetFile);
    if (!sourceId || !targetId || sourceId === targetId) return;

    const key = `${sourceId}->${targetId}`;
    let acc = edgeMap.get(key);
    if (!acc) {
      acc = {
        sourceId,
        targetId,
        importCount: 0,
        exampleFiles: new Set<string>(),
        symbols: new Set<string>(),
      };
      edgeMap.set(key, acc);
    }
    acc.importCount += 1;
    if (acc.exampleFiles.size < 5) {
      acc.exampleFiles.add(`${fromFile} -> ${targetFile}`);
    }
    for (const sym of symbols) {
      if (acc.symbols.size < 8) {
        acc.symbols.add(sym);
      }
    }
  }

  for (const file of files) {
    if (!fileToModuleId.has(file.filepath)) continue;

    if (isJsTsFile(file.filepath)) {
      const parsed = parseJsTsImports(file.filepath, file.content);
      for (const imp of parsed) {
        const target = resolveJsTsImport(
          file.filepath,
          imp.specifier,
          filesByPath,
          tsConfig,
          workspacePackageDirs
        );
        if (target) {
          recordEdge(file.filepath, target, imp.symbols);
        }
      }
    } else if (file.filepath.endsWith(".py")) {
      const parsed = parsePythonImports(file.content);
      for (const imp of parsed) {
        const target = resolvePythonImport(
          file.filepath,
          imp.specifier,
          imp.leadingDots ?? 0,
          filesByPath,
          hasSrc
        );
        if (target) {
          recordEdge(file.filepath, target, imp.symbols);
        }
      }
    } else if (file.filepath.endsWith(".java")) {
      const parsed = parseJavaImports(file.content);
      for (const imp of parsed) {
        if (imp.isWildcard) {
          const targets = javaPackageToFiles.get(imp.specifier) ?? [];
          for (const target of targets) {
            recordEdge(file.filepath, target, imp.symbols);
          }
        } else {
          const target = javaSymbolToFile.get(imp.specifier);
          if (target) {
            recordEdge(file.filepath, target, imp.symbols);
          }
        }
      }
    }
  }

  const modById = new Map<string, Module>();
  for (const mod of moduleNameToObj.values()) {
    modById.set(mod.id, mod);
  }

  const dependencies: Dependency[] = Array.from(edgeMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, acc], idx) => {
      const sourceMod = modById.get(acc.sourceId);
      const targetMod = modById.get(acc.targetId);
      return {
        id: `dep-${idx + 1}-${acc.sourceId}-${acc.targetId}`,
        sourceId: acc.sourceId,
        targetId: acc.targetId,
        importCount: acc.importCount,
        from: sourceMod?.name ?? acc.sourceId,
        to: targetMod?.name ?? acc.targetId,
        count: acc.importCount,
        exampleFiles: Array.from(acc.exampleFiles),
        symbols: Array.from(acc.symbols),
      };
    });

  const result: ModuleAnalysisResult = {
    defaultBranch,
    headSha,
    analyzedAt: new Date().toISOString(),
    modules: Array.from(moduleNameToObj.values()),
    dependencies,
    moduleFiles,
  };

  if (cachePath) {
    try {
      await fsp.mkdir(path.dirname(cachePath), { recursive: true });
      await fsp.writeFile(cachePath, JSON.stringify(result, null, 2), "utf8");
    } catch {
      // Best-effort disk cache write; ignore on read-only/ephemeral filesystems.
    }
    if (cacheKey) {
      await saveModuleSnapshotToDb(cacheKey, result);
    }
  }

  return result;
}

/**
 * Generates a short factual responsibility summary for a module strictly from its real files,
 * caching the result under `.cache/` and falling back deterministically when no API key is set.
 */
export async function generateModuleSummary(
  mod: Module,
  files: ModuleFileInfo[],
  dependsOn: Dependency[],
  usedBy: Dependency[],
  headSha: string
): Promise<{
  summary: string;
  source: "ai" | "fallback";
  model: string;
  cached: boolean;
}> {
  const config = getLlmConfig();
  const modelLabel = isLlmConfigured() ? config.model : "rule-based";
  const cacheScope = `module-${headSha}-${mod.id}`;

  const fallbackSummary = (): string => {
    const topFiles = files
      .slice(0, 5)
      .map((f) => f.path)
      .join(", ");
    const depNames = dependsOn.map((d) => d.to ?? d.targetId).join(", ");
    const userNames = usedBy.map((d) => d.from ?? d.sourceId).join(", ");
    const parts = [
      `Module "${mod.name}" contains ${mod.fileCount} file(s) (${mod.linesOfCode} lines, primary language: ${mod.language}).`,
      topFiles ? `Key files: ${topFiles}.` : "",
      depNames ? `Depends on: ${depNames}.` : "No internal module dependencies.",
      userNames ? `Used by: ${userNames}.` : "Not imported by other internal modules.",
    ].filter(Boolean);
    return parts.join(" ");
  };

  if (!isLlmConfigured()) {
    return {
      summary: fallbackSummary(),
      source: "fallback",
      model: "rule-based",
      cached: false,
    };
  }

  const cached = await readAiCache<string>(cacheScope, config.model);
  if (cached) {
    return {
      summary: cached.value,
      source: "ai",
      model: cached.model,
      cached: true,
    };
  }

  const fileList = files
    .slice(0, 30)
    .map((f) => `- ${f.path} (${f.language}, ${f.lines} lines)`)
    .join("\n");
  const depsList = dependsOn
    .map((d) => `- ${d.to ?? d.targetId} (${d.importCount} import(s))`)
    .join("\n");
  const usedByList = usedBy
    .map((d) => `- ${d.from ?? d.sourceId} (${d.importCount} import(s))`)
    .join("\n");

  const prompt = [
    `Module: ${mod.name} (path: ${mod.path})`,
    `Files (${mod.fileCount}), Lines (${mod.linesOfCode}), Language: ${mod.language}`,
    "",
    "Files in module:",
    fileList || "(none)",
    "",
    "Depends on:",
    depsList || "(none)",
    "",
    "Used by:",
    usedByList || "(none)",
    "",
    "Write a concise 2-3 sentence factual summary of this module's responsibility based ONLY on the file names and dependency edges above. Cite specific file paths. Do not invent any behavior not evident from the file names.",
  ].join("\n");

  try {
    const completion = await completeChat([
      {
        role: "system",
        content:
          "You are a factual codebase analyst. Never invent facts. Cite specific file names from the provided list.",
      },
      { role: "user", content: prompt },
    ]);
    await writeAiCache(cacheScope, completion.model, completion.content);
    return {
      summary: completion.content,
      source: "ai",
      model: completion.model,
      cached: false,
    };
  } catch {
    return {
      summary: fallbackSummary(),
      source: "fallback",
      model: modelLabel,
      cached: false,
    };
  }
}
