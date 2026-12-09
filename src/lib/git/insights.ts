import { createHash } from "node:crypto";
import type { ModuleAnalysisResult } from "@/lib/modules/analyzer";
import type {
  Commit,
  CommitActivityPoint,
  ContributorStat,
  HotspotFile,
  LanguageBreakdown,
  RepoSummary,
} from "@/lib/types";

export interface CoChangePair {
  fileA: string;
  fileB: string;
  count: number;
}

export interface RepoInsightsData {
  repo: RepoSummary;
  hotspots: HotspotFile[];
  contributors: ContributorStat[];
  commitActivity: CommitActivityPoint[];
  languages: LanguageBreakdown[];
  coChanges: CoChangePair[];
}

const LANG_COLORS: LanguageBreakdown["color"][] = [
  "violet",
  "cyan",
  "amber",
  "emerald",
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const GITHUB_USERNAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

function resolveContributorIdentity(
  name: string,
  email?: string
): { githubUsername?: string; avatarUrl?: string } {
  const cleanEmail = email?.trim() ?? "";
  if (cleanEmail) {
    const ghIdMatch = /^(\d+)\+([^@]+)@users\.noreply\.github\.com$/i.exec(cleanEmail);
    if (ghIdMatch) {
      return {
        githubUsername: ghIdMatch[2],
        avatarUrl: `https://avatars.githubusercontent.com/u/${ghIdMatch[1]}?s=64&v=4`,
      };
    }
    const ghUserMatch = /^([^@+]+)@users\.noreply\.github\.com$/i.exec(cleanEmail);
    if (ghUserMatch) {
      const username = ghUserMatch[1];
      return {
        githubUsername: username,
        avatarUrl: `https://github.com/${encodeURIComponent(username)}.png?size=64`,
      };
    }
  }

  const cleanName = name.trim();
  if (GITHUB_USERNAME_RE.test(cleanName)) {
    return {
      githubUsername: cleanName,
      avatarUrl: `https://github.com/${encodeURIComponent(cleanName)}.png?size=64`,
    };
  }

  if (cleanEmail.includes("@")) {
    const hash = createHash("sha256")
      .update(cleanEmail.toLowerCase())
      .digest("hex");
    return {
      avatarUrl: `https://www.gravatar.com/avatar/${hash}?s=64&d=404`,
    };
  }

  return {};
}

/**
 * Computes grounded repository insights strictly from real Commit[] and ModuleAnalysisResult.
 */
export function computeRepoInsights(
  summary: RepoSummary,
  commits: Commit[],
  moduleAnalysis: ModuleAnalysisResult
): RepoInsightsData {
  // 1. Contributors
  const contribMap = new Map<
    string,
    {
      name: string;
      email?: string;
      commits: number;
      additions: number;
      deletions: number;
      moduleCounts: Map<string, number>;
    }
  >();

  for (const c of commits) {
    const existing = contribMap.get(c.author) ?? {
      name: c.author,
      email: c.email,
      commits: 0,
      additions: 0,
      deletions: 0,
      moduleCounts: new Map<string, number>(),
    };
    if (!existing.email && c.email) {
      existing.email = c.email;
    }
    existing.commits += 1;
    existing.additions += c.insertions;
    existing.deletions += c.deletions;
    for (const fp of c.files ?? []) {
      const mod = fp.includes("/") ? fp.split("/")[0] : "(root)";
      existing.moduleCounts.set(mod, (existing.moduleCounts.get(mod) ?? 0) + 1);
    }
    contribMap.set(c.author, existing);
  }

  const contributors: ContributorStat[] = Array.from(contribMap.values())
    .sort((a, b) => b.commits - a.commits || a.name.localeCompare(b.name))
    .slice(0, 10)
    .map((item) => {
      let topModule = "(root)";
      let best = 0;
      for (const [mod, count] of item.moduleCounts.entries()) {
        if (count > best) {
          best = count;
          topModule = mod;
        }
      }
      const identity = resolveContributorIdentity(item.name, item.email);
      return {
        name: item.name,
        email: item.email,
        githubUsername: identity.githubUsername,
        avatarUrl: identity.avatarUrl,
        initials: getInitials(item.name),
        commits: item.commits,
        additions: item.additions,
        deletions: item.deletions,
        topModule,
      };
    });

  // 2. Commit activity (up to 8 chronological buckets)
  const sortedCommits = [...commits].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const commitActivity: CommitActivityPoint[] = [];
  if (sortedCommits.length > 0) {
    const bucketCount = Math.min(8, sortedCommits.length);
    const bucketSize = Math.max(1, Math.ceil(sortedCommits.length / bucketCount));

    for (let i = 0; i < sortedCommits.length; i += bucketSize) {
      const slice = sortedCommits.slice(i, i + bucketSize);
      const firstDate =
        slice[0]?.date.slice(0, 10) ?? `B${commitActivity.length + 1}`;
      commitActivity.push({
        label: firstDate.slice(5),
        commits: slice.length,
        merges: slice.filter((c) => c.isMerge).length,
      });
    }
  }

  // 3. File hotspots & language breakdown from default branch
  const fileLineMap = new Map<string, number>();
  const langFileCounts = new Map<string, number>();
  let totalAnalyzedFiles = 0;

  for (const files of Object.values(moduleAnalysis.moduleFiles)) {
    for (const f of files) {
      fileLineMap.set(f.path, f.lines);
      totalAnalyzedFiles += 1;
      if (f.language !== "Other") {
        langFileCounts.set(f.language, (langFileCounts.get(f.language) ?? 0) + 1);
      }
    }
  }

  const fileChurn = new Map<
    string,
    { churnCommits: number; authors: Set<string> }
  >();
  for (const c of commits) {
    for (const fp of c.files ?? []) {
      const entry = fileChurn.get(fp) ?? {
        churnCommits: 0,
        authors: new Set<string>(),
      };
      entry.churnCommits += 1;
      entry.authors.add(c.author);
      fileChurn.set(fp, entry);
    }
  }

  const hotspots: HotspotFile[] = Array.from(fileChurn.entries())
    .sort((a, b) => b[1].churnCommits - a[1].churnCommits || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([fp, stats]) => ({
      path: fp,
      churnCommits: stats.churnCommits,
      authors: stats.authors.size,
      lines: fileLineMap.get(fp) ?? 0,
    }));

  const sortedLangs = Array.from(langFileCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4);

  const languages: LanguageBreakdown[] = sortedLangs.map(([name, files], idx) => ({
    name,
    percentage:
      totalAnalyzedFiles > 0
        ? Math.round((files / totalAnalyzedFiles) * 100)
        : 0,
    files,
    color: LANG_COLORS[idx % LANG_COLORS.length],
  }));

  // 4. Files that change together (real co-change pairs across recent commits)
  const pairCounts = new Map<string, CoChangePair>();
  const coChangeWindow = commits.slice(0, 400);
  for (const c of coChangeWindow) {
    const files = [...new Set(c.files ?? [])].slice(0, 20).sort();
    for (let i = 0; i < files.length; i += 1) {
      for (let j = i + 1; j < files.length; j += 1) {
        const key = `${files[i]}|||${files[j]}`;
        const existing = pairCounts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          pairCounts.set(key, { fileA: files[i], fileB: files[j], count: 1 });
        }
      }
    }
  }
  const coChanges = Array.from(pairCounts.values())
    .filter((p) => p.count >= 2)
    .sort((a, b) => b.count - a.count || a.fileA.localeCompare(b.fileA))
    .slice(0, 6);

  return {
    repo: summary,
    hotspots,
    contributors,
    commitActivity,
    languages,
    coChanges,
  };
}
