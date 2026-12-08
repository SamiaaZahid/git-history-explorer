-- Optional Neon PostgreSQL schema for Git History Explorer.
-- When DATABASE_URL is unset or unreachable, the application falls back to local .cache/.

CREATE TABLE IF NOT EXISTS repo_manifests (
  cache_key TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  full_name TEXT NOT NULL,
  head_sha TEXT NOT NULL,
  cached_at TIMESTAMPTZ NOT NULL,
  summary_json JSONB NOT NULL,
  manifest_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_repo_manifests_cached_at
  ON repo_manifests (cached_at DESC);

CREATE TABLE IF NOT EXISTS module_snapshots (
  cache_key TEXT PRIMARY KEY,
  default_branch TEXT NOT NULL,
  head_sha TEXT NOT NULL,
  analyzed_at TIMESTAMPTZ NOT NULL,
  snapshot_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
