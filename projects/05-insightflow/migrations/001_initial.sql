-- InsightFlow initial schema migration

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  properties JSONB DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY,
  event_id TEXT UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(user_id),
  event TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  properties JSONB DEFAULT '{}'
);

-- Index for event + time queries (top events, funnel)
CREATE INDEX IF NOT EXISTS idx_events_event_occurred ON events (event, occurred_at);

-- Index for time-based range scans (DAU/WAU/MAU)
CREATE INDEX IF NOT EXISTS idx_events_occurred_user ON events (occurred_at, user_id);

-- Index for user-based queries (retention)
CREATE INDEX IF NOT EXISTS idx_events_user_id ON events (user_id);
