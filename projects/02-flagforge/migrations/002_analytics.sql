-- FlagForge: Analytics/exposure events migration

CREATE TABLE IF NOT EXISTS exposure_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flag_id     UUID NOT NULL REFERENCES flags(id) ON DELETE CASCADE,
  flag_key    TEXT NOT NULL,
  context_key TEXT NOT NULL,
  variant     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exposure_events_flag_key ON exposure_events(flag_key);
CREATE INDEX IF NOT EXISTS idx_exposure_events_created_at ON exposure_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_exposure_events_flag_key_variant ON exposure_events(flag_key, variant);
