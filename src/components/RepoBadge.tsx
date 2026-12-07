import type { RepoSummary } from "@/lib/types";

interface RepoBadgeProps {
  /** Repository metadata rendered in the badge. */
  repo: RepoSummary;
  /** Optional compact display mode. */
  compact?: boolean;
}

/**
 * Displays the currently active repository name, default branch, and commit count.
 */
export function RepoBadge({ repo, compact = false }: RepoBadgeProps) {
  return (
    <div className="p-3 rounded-md bg-surface-container border border-outline-variant flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-mono-sm text-on-surface truncate">
          {repo.fullName}
        </span>
        <span
          className="w-2 h-2 rounded-full bg-success shrink-0"
          title="Local cache ready"
        />
      </div>
      {!compact && (
        <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
          {repo.defaultBranch} • {repo.totalCommits.toLocaleString()} commits
        </span>
      )}
    </div>
  );
}
