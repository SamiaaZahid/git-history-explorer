import crypto from "node:crypto";
import { RepoErrors, RepoIngestionError } from "./errors";
import { ingestRepository, type IngestionProgressEvent } from "./ingest";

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
};

const jobs = globalForJobs.__repoIngestionJobs ?? new Map<string, RepoIngestionJob>();
globalForJobs.__repoIngestionJobs = jobs;

function emitJobEvent(job: RepoIngestionJob, event: IngestionProgressEvent): void {
  job.events.push(event);
  if (event.stage === "done" || event.stage === "error") {
    job.completed = true;
  }
  for (const listener of job.listeners) {
    listener(event);
  }
}

/**
 * Creates a new ingestion job and begins cloning/indexing in the background.
 */
export function startIngestionJob(url: string, fullName: string): RepoIngestionJob {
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
