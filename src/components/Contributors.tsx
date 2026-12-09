"use client";

import { useState } from "react";
import Link from "next/link";
import { GlassPanel } from "@/components/GlassPanel";
import type { ContributorStat } from "@/lib/types";

interface ContributorsProps {
  repoId: string;
  contributors: ContributorStat[];
  totalContributors: number;
}

const AVATAR_GRADIENTS = [
  "from-violet-600/80 to-indigo-500/80 border-violet-300/40",
  "from-cyan-600/80 to-teal-500/80 border-cyan-300/40",
  "from-emerald-600/80 to-green-500/80 border-emerald-300/40",
  "from-amber-600/80 to-orange-500/80 border-amber-300/40",
  "from-rose-600/80 to-pink-500/80 border-rose-300/40",
  "from-blue-600/80 to-sky-500/80 border-blue-300/40",
];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function ContributorAvatar({
  person,
  sizeClass = "w-7 h-7",
}: {
  person: Pick<ContributorStat, "name" | "email" | "githubUsername" | "avatarUrl">;
  sizeClass?: string;
}) {
  const identiconUrl = `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(
    person.name
  )}`;
  const candidates: string[] = [];
  if (person.avatarUrl) {
    candidates.push(person.avatarUrl);
  }
  if (person.githubUsername) {
    const githubPng = `https://github.com/${encodeURIComponent(
      person.githubUsername
    )}.png?size=64`;
    if (!candidates.includes(githubPng)) {
      candidates.push(githubPng);
    }
  }
  if (!candidates.includes(identiconUrl)) {
    candidates.push(identiconUrl);
  }

  const [candidateIndex, setCandidateIndex] = useState(0);
  const currentSrc = candidates[candidateIndex];

  if (!currentSrc) {
    const gradientClass =
      AVATAR_GRADIENTS[hashString(person.email || person.name) % AVATAR_GRADIENTS.length];
    return (
      <span
        className={`${sizeClass} rounded-full bg-gradient-to-br ${gradientClass} border flex items-center justify-center text-white shrink-0`}
        title={person.name}
      >
        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
          person
        </span>
      </span>
    );
  }

  return (
    <img
      src={currentSrc}
      alt={person.name}
      title={person.email ? `${person.name} (${person.email})` : person.name}
      onError={() => {
        setCandidateIndex((prev) => prev + 1);
      }}
      className={`${sizeClass} rounded-full object-cover border border-white/20 bg-surface-container shrink-0`}
    />
  );
}

/**
 * Contributors summary card displaying real Git committers, commit counts,
 * percentages, and distinct per-contributor profile avatars.
 */
export function Contributors({
  repoId,
  contributors,
  totalContributors,
}: ContributorsProps) {
  const totalCommits = Math.max(
    1,
    contributors.reduce((sum, c) => sum + c.commits, 0)
  );
  const idQuery = `?id=${encodeURIComponent(repoId)}`;

  return (
    <GlassPanel className="p-4 flex flex-col justify-between gap-3">
      <div className="flex flex-col gap-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-title-md text-electric-violet"
              aria-hidden="true"
            >
              group
            </span>
            <h2 className="font-title text-title-md text-on-surface">
              Contributors
            </h2>
          </div>
          <span className="font-mono text-mono-sm text-secondary">
            {totalContributors}
          </span>
        </div>

        <div className="rounded-md bg-[#07080F]/65 border border-white/[0.06] p-2.5 h-60 overflow-y-auto flex flex-col gap-2.5">
          {contributors.length > 0 ? (
            contributors.slice(0, 8).map((person) => {
              const pct = Math.round((person.commits / totalCommits) * 100);
              return (
                <div
                  key={`${person.name}-${person.email ?? ""}`}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ContributorAvatar person={person} />
                    <span className="font-body text-body-sm text-on-surface truncate">
                      {person.name}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-secondary whitespace-nowrap tabular-nums">
                    {person.commits} commits ({pct}%)
                  </span>
                </div>
              );
            })
          ) : (
            <span className="font-body text-body-sm text-on-surface-variant">
              No contributor metadata found.
            </span>
          )}
        </div>
      </div>

      <Link
        href={`/insights${idQuery}`}
        className="text-label-sm font-label text-secondary hover:underline inline-flex items-center gap-1"
      >
        View all contributor stats →
      </Link>
    </GlassPanel>
  );
}
