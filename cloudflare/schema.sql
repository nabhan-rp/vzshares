-- Cloudflare D1 Schema for VZ Shares (shares.vz.gay / alias 301 share.vz.gay)
-- Stores share bundles, mirror health history, hashed client API tokens,
-- encrypted host API credentials, custom upload profiles, R2 transit sessions, and cron logs.

CREATE TABLE IF NOT EXISTS share_bundles (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  sha256 TEXT DEFAULT NULL,
  owner_sub TEXT DEFAULT NULL,
  owner_label TEXT NOT NULL DEFAULT 'Publik',
  has_password INTEGER NOT NULL DEFAULT 0,
  password_salt TEXT DEFAULT NULL,
  password_hash TEXT DEFAULT NULL,
  downloads INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT DEFAULT NULL,
  last_checked_at TEXT DEFAULT NULL,
  deleted_at TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_share_bundles_owner_created
  ON share_bundles (owner_sub, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_share_bundles_created
  ON share_bundles (deleted_at, created_at DESC);

CREATE TABLE IF NOT EXISTS share_mirrors (
  id TEXT PRIMARY KEY,
  bundle_slug TEXT NOT NULL,
  host_id TEXT NOT NULL,
  host_name TEXT NOT NULL,
  domain TEXT NOT NULL,
  url TEXT NOT NULL,
  direct_url TEXT DEFAULT NULL,
  status TEXT NOT NULL DEFAULT 'unchecked',
  http_status INTEGER DEFAULT NULL,
  latency_ms INTEGER DEFAULT NULL,
  retention TEXT NOT NULL DEFAULT 'Sesuai host',
  error_message TEXT DEFAULT NULL,
  last_checked_at TEXT DEFAULT NULL,
  FOREIGN KEY (bundle_slug) REFERENCES share_bundles(slug) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_share_mirrors_bundle
  ON share_mirrors (bundle_slug, status, latency_ms ASC);

-- Hashed client Public REST API tokens (raw token is NEVER stored in D1)
CREATE TABLE IF NOT EXISTS user_api_tokens (
  id TEXT PRIMARY KEY,
  owner_sub TEXT NOT NULL,
  label TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '["shares:read","shares:write"]',
  created_at TEXT NOT NULL,
  last_used_at TEXT DEFAULT NULL,
  revoked_at TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_api_tokens_owner
  ON user_api_tokens (owner_sub, revoked_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_api_tokens_hash
  ON user_api_tokens (token_hash);

-- Encrypted + hashed per-host credentials (e.g. VZ Files user hash, Catbox userhash, Gofile token)
CREATE TABLE IF NOT EXISTS user_host_credentials (
  owner_sub TEXT NOT NULL,
  host_id TEXT NOT NULL,
  host_name TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  encrypted_secret TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_sub, host_id)
);

CREATE INDEX IF NOT EXISTS idx_user_host_credentials_owner
  ON user_host_credentials (owner_sub, updated_at DESC);

-- Saved user upload profiles & preferences
CREATE TABLE IF NOT EXISTS user_upload_profiles (
  id TEXT PRIMARY KEY,
  owner_sub TEXT NOT NULL,
  name TEXT NOT NULL,
  host_ids_json TEXT NOT NULL DEFAULT '[]',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_upload_profiles_owner
  ON user_upload_profiles (owner_sub, updated_at DESC);

-- Temporary R2 transit / chunked upload staging ledger
CREATE TABLE IF NOT EXISTS upload_transit_sessions (
  upload_id TEXT PRIMARY KEY,
  owner_sub TEXT DEFAULT NULL,
  r2_prefix TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  total_size INTEGER NOT NULL DEFAULT 0,
  chunk_size INTEGER NOT NULL DEFAULT 4194304,
  total_chunks INTEGER NOT NULL DEFAULT 1,
  uploaded_chunks_json TEXT NOT NULL DEFAULT '[]',
  target_hosts_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'staging',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_upload_transit_expires
  ON upload_transit_sessions (status, expires_at ASC);

-- Cron link-checker run history
CREATE TABLE IF NOT EXISTS cron_link_runs (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  checked_bundles INTEGER NOT NULL DEFAULT 0,
  checked_mirrors INTEGER NOT NULL DEFAULT 0,
  alive_count INTEGER NOT NULL DEFAULT 0,
  dead_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_cron_link_runs_finished
  ON cron_link_runs (finished_at DESC);
