-- FlagForge: API key lookup hash for O(1) constant-time lookup
--
-- lookup_hash = lowercase hex SHA-256 of the raw API key.
-- SHA-256 is used here solely as a lookup index (the raw key is high-entropy
-- random, so SHA-256 is safe for this purpose). It is NOT the verification
-- secret — key_hash (argon2) remains the verification secret.
--
-- NOTE: Keys created before this migration lack a lookup_hash and cannot be
-- used after this migration is applied. Re-issue any keys that were created
-- prior to running this migration.

ALTER TABLE api_keys
  ADD COLUMN IF NOT EXISTS lookup_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_api_keys_lookup_hash
  ON api_keys(lookup_hash)
  WHERE lookup_hash IS NOT NULL;
