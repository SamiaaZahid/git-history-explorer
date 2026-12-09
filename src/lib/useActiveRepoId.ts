"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

const STORAGE_KEY = "git-explorer:activeRepoId";

export function saveActiveRepoId(repoId: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, repoId);
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export function loadActiveRepoId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function normalizeRepoParam(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  if (!trimmed) return null;
  return trimmed.includes("/") ? trimmed.replace("/", "__") : trimmed;
}

/**
 * Resolves the active analyzed repository ID from URL (`?repo=` or `?id=`),
 * localStorage, or the most recently cached repository via GET /api/repo.
 */
export function useActiveRepoId(): {
  repoId: string | null;
  resolving: boolean;
} {
  const searchParams = useSearchParams();
  const paramId = normalizeRepoParam(
    searchParams.get("repo") ?? searchParams.get("id")
  );
  const [repoId, setRepoId] = useState<string | null>(paramId);
  const [resolving, setResolving] = useState<boolean>(!paramId);

  useEffect(() => {
    if (paramId) {
      saveActiveRepoId(paramId);
      setRepoId(paramId);
      setResolving(false);
      return;
    }

    const stored = loadActiveRepoId();
    if (stored) {
      setRepoId(stored);
      setResolving(false);
      return;
    }

    let cancelled = false;
    fetch("/api/repo")
      .then((res) => (res.ok ? res.json() : { repos: [] }))
      .then((data: { repos?: Array<{ id: string }> }) => {
        if (cancelled) return;
        const firstId = data.repos?.[0]?.id ?? null;
        if (firstId) {
          saveActiveRepoId(firstId);
        }
        setRepoId(firstId);
      })
      .catch(() => {
        if (!cancelled) setRepoId(null);
      })
      .finally(() => {
        if (!cancelled) setResolving(false);
      });

    return () => {
      cancelled = true;
    };
  }, [paramId]);

  return { repoId, resolving };
}
