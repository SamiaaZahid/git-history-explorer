import { neon } from "@neondatabase/serverless";
import type { CachedRepoManifest } from "@/lib/git/ingest";
import type { ModuleAnalysisResult } from "@/lib/modules/analyzer";
import type { RepoSummary } from "@/lib/types";

let schemaInitialized = false;

/**
 * Returns true only when DATABASE_URL is configured and looks like a Postgres connection string.
 */
export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && /^postgres(ql)?:\/\//i.test(url));
}

function getSqlClient() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url || !/^postgres(ql)?:\/\//i.test(url)) {
    return null;
  }
  return neon(url);
}

/**
 * Lazily ensures PostgreSQL tables exist. Never throws on connection failures.
 */
export async function ensureDbSchema(): Promise<boolean> {
  if (schemaInitialized) return true;
  const sql = getSqlClient();
  if (!sql) return false;

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS repo_manifests (
        cache_key TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        full_name TEXT NOT NULL,
        head_sha TEXT NOT NULL,
        cached_at TIMESTAMPTZ NOT NULL,
        summary_json JSONB NOT NULL,
        manifest_json JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_repo_manifests_cached_at
        ON repo_manifests (cached_at DESC)
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS module_snapshots (
        cache_key TEXT PRIMARY KEY,
        default_branch TEXT NOT NULL,
        head_sha TEXT NOT NULL,
        analyzed_at TIMESTAMPTZ NOT NULL,
        snapshot_json JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    schemaInitialized = true;
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves an analyzed repository manifest to Neon PostgreSQL when configured.
 * Returns true if persisted to DB, false if skipped or unreachable.
 */
export async function saveRepoManifestToDb(
  cacheKey: string,
  manifest: CachedRepoManifest
): Promise<boolean> {
  if (!(await ensureDbSchema())) return false;
  const sql = getSqlClient();
  if (!sql) return false;

  try {
    await sql`
      INSERT INTO repo_manifests (
        cache_key, url, full_name, head_sha, cached_at, summary_json, manifest_json, updated_at
      )
      VALUES (
        ${cacheKey},
        ${manifest.url},
        ${manifest.summary.fullName},
        ${manifest.headSha},
        ${manifest.cachedAt},
        ${JSON.stringify(manifest.summary)}::jsonb,
        ${JSON.stringify(manifest)}::jsonb,
        NOW()
      )
      ON CONFLICT (cache_key) DO UPDATE SET
        url = EXCLUDED.url,
        full_name = EXCLUDED.full_name,
        head_sha = EXCLUDED.head_sha,
        cached_at = EXCLUDED.cached_at,
        summary_json = EXCLUDED.summary_json,
        manifest_json = EXCLUDED.manifest_json,
        updated_at = NOW()
    `;
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads a repository manifest from Neon PostgreSQL if configured and reachable.
 */
export async function readRepoManifestFromDb(
  cacheKey: string
): Promise<CachedRepoManifest | null> {
  if (!(await ensureDbSchema())) return null;
  const sql = getSqlClient();
  if (!sql) return null;

  try {
    const rows = (await sql`
      SELECT manifest_json
      FROM repo_manifests
      WHERE cache_key = ${cacheKey}
      LIMIT 1
    `) as Array<{ manifest_json: CachedRepoManifest }>;

    return rows[0]?.manifest_json ?? null;
  } catch {
    return null;
  }
}

/**
 * Lists repository summaries stored in Neon PostgreSQL, ordered by cached_at DESC.
 */
export async function listReposFromDb(): Promise<
  Array<{ id: string; cachedAt: string; summary: RepoSummary }>
> {
  if (!(await ensureDbSchema())) return [];
  const sql = getSqlClient();
  if (!sql) return [];

  try {
    const rows = (await sql`
      SELECT cache_key, cached_at, summary_json
      FROM repo_manifests
      ORDER BY cached_at DESC
      LIMIT 50
    `) as Array<{
      cache_key: string;
      cached_at: string;
      summary_json: RepoSummary;
    }>;

    return rows.map((r) => ({
      id: r.cache_key,
      cachedAt:
        typeof r.cached_at === "string"
          ? r.cached_at
          : new Date(r.cached_at).toISOString(),
      summary: r.summary_json,
    }));
  } catch {
    return [];
  }
}

/**
 * Saves a module dependency snapshot to Neon PostgreSQL when configured.
 */
export async function saveModuleSnapshotToDb(
  cacheKey: string,
  snapshot: ModuleAnalysisResult
): Promise<boolean> {
  if (!(await ensureDbSchema())) return false;
  const sql = getSqlClient();
  if (!sql) return false;

  try {
    await sql`
      INSERT INTO module_snapshots (
        cache_key, default_branch, head_sha, analyzed_at, snapshot_json, updated_at
      )
      VALUES (
        ${cacheKey},
        ${snapshot.defaultBranch},
        ${snapshot.headSha},
        ${snapshot.analyzedAt},
        ${JSON.stringify(snapshot)}::jsonb,
        NOW()
      )
      ON CONFLICT (cache_key) DO UPDATE SET
        default_branch = EXCLUDED.default_branch,
        head_sha = EXCLUDED.head_sha,
        analyzed_at = EXCLUDED.analyzed_at,
        snapshot_json = EXCLUDED.snapshot_json,
        updated_at = NOW()
    `;
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads a module dependency snapshot from Neon PostgreSQL if headSha matches.
 */
export async function readModuleSnapshotFromDb(
  cacheKey: string,
  expectedHeadSha: string
): Promise<ModuleAnalysisResult | null> {
  if (!(await ensureDbSchema())) return null;
  const sql = getSqlClient();
  if (!sql) return null;

  try {
    const rows = (await sql`
      SELECT snapshot_json
      FROM module_snapshots
      WHERE cache_key = ${cacheKey} AND head_sha = ${expectedHeadSha}
      LIMIT 1
    `) as Array<{ snapshot_json: ModuleAnalysisResult }>;

    return rows[0]?.snapshot_json ?? null;
  } catch {
    return null;
  }
}

/** Resets internal schema flag (for unit testing). */
export function _resetDbSchemaStateForTests(): void {
  schemaInitialized = false;
}
