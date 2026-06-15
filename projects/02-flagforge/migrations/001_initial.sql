-- FlagForge: Initial schema migration

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Flags table
CREATE TABLE IF NOT EXISTS flags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key         TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT,
  flag_type   TEXT NOT NULL DEFAULT 'boolean' CHECK (flag_type IN ('boolean', 'multivariate')),
  enabled     BOOLEAN NOT NULL DEFAULT false,
  percentage  NUMERIC(5,2) NOT NULL DEFAULT 100 CHECK (percentage >= 0 AND percentage <= 100),
  variants    JSONB NOT NULL DEFAULT '[]',
  rules       JSONB NOT NULL DEFAULT '[]',
  archived    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flags_key ON flags(key) WHERE archived = false;
CREATE INDEX IF NOT EXISTS idx_flags_created_at ON flags(created_at DESC);

-- API keys table
CREATE TABLE IF NOT EXISTS api_keys (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  key_hash    TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Audit log table
CREATE TABLE IF NOT EXISTS audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flag_id      UUID NOT NULL REFERENCES flags(id) ON DELETE CASCADE,
  actor        TEXT NOT NULL,
  action       TEXT NOT NULL,
  before_state JSONB,
  after_state  JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_flag_id ON audit_logs(flag_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
