import crypto from "node:crypto";
import { RepoErrors, RepoIngestionError } from "./errors";
import {
  getRepoDir,
  ingestRepository,
  readCachedManifest,
  type CachedRepoManifest,
  type IngestionProgressEvent,
} from "./ingest";

export interface RepoIngestionJob {
  id: string;
  url: string;
  fullName: string;
  events: IngestionProgressEvent[];
  listeners: Set<(event: IngestionProgressEvent) => void>;
  completed: boolean;
  createdAt: number;
}

const globalForJobs = globalThis as unknown as {
  __repoIngestionJobs?: Map<string, RepoIngestionJob>;
  __activeJobsByRepo?: Map<string, RepoIngestionJob>;
};

const jobs = globalForJobs.__repoIngestionJobs ?? new Map<string, RepoIngestionJob>();
globalForJobs.__repoIngestionJobs = jobs;

const activeJobsByRepo =
  globalForJobs.__activeJobsByRepo ?? new Map<string, RepoIngestionJob>();
globalForJobs.__activeJobsByRepo = activeJobsByRepo;

function emitJobEvent(job: RepoIngestionJob, event: IngestionProgressEvent): void {
  job.events.push(event);
  if (event.stage === "done" || event.stage === "error") {
    job.completed = true;
    activeJobsByRepo.delete(job.fullName.toLowerCase());
  }
  for (const listener of job.listeners) {
    listener(event);
  }
}

/**
 * Creates a new ingestion job (or reuses an active in-flight job for the same repo)
 * and begins cloning/indexing in the background.
 */
export function startIngestionJob(url: string, fullName: string): RepoIngestionJob {
  const repoKey = fullName.toLowerCase();
  const existing = activeJobsByRepo.get(repoKey);
  if (existing && !existing.completed) {
    return existing;
  }

  const id = crypto.randomUUID();
  const job: RepoIngestionJob = {
    id,
    url,
    fullName,
    events: [],
    listeners: new Set(),
    completed: false,
    createdAt: Date.now(),
  };
  jobs.set(id, job);
  activeJobsByRepo.set(repoKey, job);

  void ingestRepository(url, (event) => {
    emitJobEvent(job, event);
  }).catch((err: unknown) => {
    const repoErr =
      err instanceof RepoIngestionError
        ? err
        : RepoErrors.networkFailure(
            err instanceof Error ? err.message : undefined
          );
    emitJobEvent(job, {
      stage: "error",
      message: repoErr.message,
      error: repoErr.toJSON(),
    });
  });

  return job;
}

/**
 * Retrieves an existing ingestion job by ID.
 */
export function getIngestionJob(id: string): RepoIngestionJob | undefined {
  return jobs.get(id);
}

/**
 * Resolves a repository identifier (either an active ingestion job ID or an `owner__repo` cache key)
 * to its local `.cache/repos/<owner>__<repo>` path and cached manifest.
 */
export async function resolveRepoData(id: string): Promise<{
  cacheKey: string;
  repoDir: string;
  manifest: CachedRepoManifest;
} | null> {
  const job = jobs.get(id);
  const cacheKey = job ? job.fullName.replace("/", "__") : id;

  // Reject path traversal in raw cacheKey IDs.
  if (!/^[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+$/.test(cacheKey)) {
    return null;
  }

  const manifest = await readCachedManifest(cacheKey);
  if (!manifest) return null;

  return {
    cacheKey,
    repoDir: getRepoDir(cacheKey),
    manifest,
  };
}
