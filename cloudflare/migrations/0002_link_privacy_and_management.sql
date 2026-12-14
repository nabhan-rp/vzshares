-- Migration 0002: VZ RTC-style link privacy, lifecycle, tombstones, invite keys, and R2 single-file SHA-256 deduplication (D1)

ALTER TABLE share_bundles ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public';
ALTER TABLE share_bundles ADD COLUMN privacy_preset TEXT NOT NULL DEFAULT 'public_unlocked';
ALTER TABLE share_bundles ADD COLUMN access_mode TEXT NOT NULL DEFAULT 'open';
ALTER TABLE share_bundles ADD COLUMN allowed_emails_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE share_bundles ADD COLUMN require_key INTEGER NOT NULL DEFAULT 0;
ALTER TABLE share_bundles ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE share_bundles ADD COLUMN is_revoked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE share_bundles ADD COLUMN revoked_at TEXT DEFAULT NULL;
ALTER TABLE share_bundles ADD COLUMN rotated_from_slug TEXT DEFAULT NULL;
ALTER TABLE share_bundles ADD COLUMN updated_at TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_share_bundles_public_visibility
  ON share_bundles (visibility, is_active, is_revoked, deleted_at, created_at DESC);

CREATE TABLE IF NOT EXISTS share_slug_tombstones (
  slug TEXT PRIMARY KEY,
  owner_sub TEXT NOT NULL,
  bundle_title TEXT NOT NULL DEFAULT '',
  replaced_by_slug TEXT DEFAULT NULL,
  reason TEXT NOT NULL DEFAULT 'revoked',
  revoked_at TEXT NOT NULL,
  reclaimed_at TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_share_slug_tombstones_owner
  ON share_slug_tombstones (owner_sub, revoked_at DESC);

CREATE TABLE IF NOT EXISTS share_access_keys (
  id TEXT PRIMARY KEY,
  bundle_slug TEXT NOT NULL,
  owner_sub TEXT NOT NULL,
  label TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  max_uses INTEGER DEFAULT NULL,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT DEFAULT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT DEFAULT NULL,
  revoked_at TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_share_access_keys_bundle
  ON share_access_keys (bundle_slug, revoked_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_share_access_keys_hash
  ON share_access_keys (key_hash);

-- Single-file content-addressed R2 transit blobs (SHA-256 deduplicated with ref-counting)
CREATE TABLE IF NOT EXISTS r2_transit_blobs (
  sha256 TEXT PRIMARY KEY,
  r2_key TEXT NOT NULL,
  total_size INTEGER NOT NULL DEFAULT 0,
  ref_count INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_r2_transit_blobs_expires
  ON r2_transit_blobs (expires_at ASC);

ALTER TABLE upload_transit_sessions ADD COLUMN content_sha256 TEXT DEFAULT NULL;
ALTER TABLE upload_transit_sessions ADD COLUMN r2_object_key TEXT DEFAULT NULL;
ALTER TABLE upload_transit_sessions ADD COLUMN r2_multipart_id TEXT DEFAULT NULL;
ALTER TABLE upload_transit_sessions ADD COLUMN uploaded_parts_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE upload_transit_sessions ADD COLUMN deduplicated INTEGER NOT NULL DEFAULT 0;
