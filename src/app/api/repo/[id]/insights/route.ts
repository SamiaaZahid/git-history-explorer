import { NextResponse } from "next/server";
import { resolveRepoData } from "@/lib/git/jobs";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";
import type {
  CommitActivityPoint,
  ContributorStat,
  HotspotFile,
  LanguageBreakdown,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

/**
 * GET /api/repo/[id]/insights
 * Computes real contributor stats, commit activity buckets, file churn hotspots,
 * and language breakdown from the cached repository manifest and default branch tree.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const resolved = await resolveRepoData(id);

  if (!resolved) {
    return NextResponse.json(
      {
        code: "REPO_NOT_FOUND",
        message: `Analyzed repository "${id}" was not found in local cache.`,
        retryHint: "Analyze the repository first via POST /api/repo.",
      },
      { status: 404 }
    );
  }

  const { commits, summary } = resolved.manifest;

  // 1. Contributors
  const contribMap = new Map<
    string,
    {
      name: string;
      commits: number;
      additions: number;
      deletions: number;
      moduleCounts: Map<string, number>;
    }
  >();

  for (const c of commits) {
    const existing = contribMap.get(c.author) ?? {
      name: c.author,
      commits: 0,
      additions: 0,
      deletions: 0,
      moduleCounts: new Map<string, number>(),
    };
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
    .sort((a, b) => b.commits - a.commits)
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
      return {
        name: item.name,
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
  const bucketCount = Math.min(8, Math.max(1, sortedCommits.length));
  const bucketSize = Math.max(1, Math.ceil(sortedCommits.length / bucketCount));
  const commitActivity: CommitActivityPoint[] = [];

  for (let i = 0; i < sortedCommits.length; i += bucketSize) {
    const slice = sortedCommits.slice(i, i + bucketSize);
    const firstDate = slice[0]?.date.slice(0, 10) ?? `B${commitActivity.length + 1}`;
    commitActivity.push({
      label: firstDate.slice(5), // MM-DD
      commits: slice.length,
      merges: slice.filter((c) => c.isMerge).length,
    });
  }

  // 3. File hotspots & language breakdown from default branch
  const moduleAnalysis = await analyzeRepositoryModules(
    resolved.repoDir,
    summary.defaultBranch,
    commits,
    resolved.cacheKey
  );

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
    .sort((a, b) => b[1].churnCommits - a[1].churnCommits)
    .slice(0, 8)
    .map(([fp, stats]) => ({
      path: fp,
      churnCommits: stats.churnCommits,
      authors: stats.authors.size,
      lines: fileLineMap.get(fp) ?? 0,
    }));

  const sortedLangs = Array.from(langFileCounts.entries())
    .sort((a, b) => b[1] - a[1])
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

  return NextResponse.json({
    repo: summary,
    hotspots,
    contributors,
    commitActivity,
    languages,
  });
}
