import type pg from 'pg';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface FlagRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  flag_type: 'boolean' | 'multivariate';
  enabled: boolean;
  percentage: number;
  variants: VariantDefinition[];
  rules: RuleDefinition[];
  archived: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface VariantDefinition {
  key: string;
  value: unknown;
  weight: number; // 0–100, weights must sum to 100
}

export interface RuleDefinition {
  attribute: string;
  operator: 'eq' | 'in' | 'gt' | 'contains';
  value: unknown;
  variant?: string; // multivariate only
}

export interface AuditLogRow {
  id: string;
  flag_id: string;
  actor: string;
  action: string;
  before_state: unknown;
  after_state: unknown;
  created_at: Date;
}

export interface ApiKeyRow {
  id: string;
  name: string;
  key_hash: string;
  lookup_hash: string | null;
  created_at: Date;
}

export interface ExposureEventRow {
  id: string;
  flag_id: string;
  flag_key: string;
  context_key: string;
  variant: string;
  created_at: Date;
}

// ─── Flag Queries ──────────────────────────────────────────────────────────────

export async function insertFlag(
  db: pg.Pool | pg.PoolClient,
  params: {
    key: string;
    name: string;
    description: string | null;
    flag_type: 'boolean' | 'multivariate';
    enabled: boolean;
    percentage: number;
    variants: VariantDefinition[];
    rules: RuleDefinition[];
  }
): Promise<FlagRow> {
  const result = await db.query<FlagRow>(
    `INSERT INTO flags (key, name, description, flag_type, enabled, percentage, variants, rules)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [
      params.key,
      params.name,
      params.description,
      params.flag_type,
      params.enabled,
      params.percentage,
      JSON.stringify(params.variants),
      JSON.stringify(params.rules),
    ]
  );
  return result.rows[0];
}

export async function selectFlagByKey(
  db: pg.Pool | pg.PoolClient,
  key: string
): Promise<FlagRow | null> {
  const result = await db.query<FlagRow>(
    `SELECT * FROM flags WHERE key = $1 AND archived = false`,
    [key]
  );
  return result.rows[0] ?? null;
}

export async function selectFlagById(
  db: pg.Pool | pg.PoolClient,
  id: string
): Promise<FlagRow | null> {
  const result = await db.query<FlagRow>(
    `SELECT * FROM flags WHERE id = $1`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function selectAllFlags(
  db: pg.Pool | pg.PoolClient,
  includeArchived = false
): Promise<FlagRow[]> {
  const result = await db.query<FlagRow>(
    `SELECT * FROM flags WHERE ($1 OR archived = false) ORDER BY created_at DESC`,
    [includeArchived]
  );
  return result.rows;
}

export async function updateFlag(
  db: pg.Pool | pg.PoolClient,
  id: string,
  params: {
    name?: string;
    description?: string | null;
    enabled?: boolean;
    percentage?: number;
    variants?: VariantDefinition[];
    rules?: RuleDefinition[];
  }
): Promise<FlagRow | null> {
  const result = await db.query<FlagRow>(
    `UPDATE flags
     SET name        = COALESCE($2, name),
         description = COALESCE($3, description),
         enabled     = COALESCE($4, enabled),
         percentage  = COALESCE($5, percentage),
         variants    = COALESCE($6, variants),
         rules       = COALESCE($7, rules),
         updated_at  = now()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      params.name ?? null,
      params.description ?? null,
      params.enabled ?? null,
      params.percentage ?? null,
      params.variants ? JSON.stringify(params.variants) : null,
      params.rules ? JSON.stringify(params.rules) : null,
    ]
  );
  return result.rows[0] ?? null;
}

export async function archiveFlag(
  db: pg.Pool | pg.PoolClient,
  id: string
): Promise<FlagRow | null> {
  const result = await db.query<FlagRow>(
    `UPDATE flags SET archived = true, updated_at = now() WHERE id = $1 RETURNING *`,
    [id]
  );
  return result.rows[0] ?? null;
}

// ─── Audit Log Queries ─────────────────────────────────────────────────────────

export async function insertAuditLog(
  db: pg.Pool | pg.PoolClient,
  params: {
    flag_id: string;
    actor: string;
    action: string;
    before_state: unknown;
    after_state: unknown;
  }
): Promise<AuditLogRow> {
  const result = await db.query<AuditLogRow>(
    `INSERT INTO audit_logs (flag_id, actor, action, before_state, after_state)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [
      params.flag_id,
      params.actor,
      params.action,
      JSON.stringify(params.before_state),
      JSON.stringify(params.after_state),
    ]
  );
  return result.rows[0];
}

export async function selectAuditLogsByFlag(
  db: pg.Pool | pg.PoolClient,
  flag_id: string
): Promise<AuditLogRow[]> {
  const result = await db.query<AuditLogRow>(
    `SELECT * FROM audit_logs WHERE flag_id = $1 ORDER BY created_at DESC`,
    [flag_id]
  );
  return result.rows;
}

// ─── API Key Queries ───────────────────────────────────────────────────────────

export async function insertApiKey(
  db: pg.Pool | pg.PoolClient,
  params: { name: string; key_hash: string; lookup_hash: string }
): Promise<ApiKeyRow> {
  const result = await db.query<ApiKeyRow>(
    `INSERT INTO api_keys (name, key_hash, lookup_hash) VALUES ($1, $2, $3) RETURNING *`,
    [params.name, params.key_hash, params.lookup_hash]
  );
  return result.rows[0];
}

export async function selectApiKeyByLookupHash(
  db: pg.Pool | pg.PoolClient,
  lookupHash: string
): Promise<ApiKeyRow | null> {
  const result = await db.query<ApiKeyRow>(
    `SELECT id, name, key_hash, lookup_hash, created_at FROM api_keys WHERE lookup_hash = $1`,
    [lookupHash]
  );
  return result.rows[0] ?? null;
}

export async function selectAllApiKeys(
  db: pg.Pool | pg.PoolClient
): Promise<ApiKeyRow[]> {
  const result = await db.query<ApiKeyRow>(
    `SELECT id, name, key_hash, lookup_hash, created_at FROM api_keys ORDER BY created_at DESC`,
    []
  );
  return result.rows;
}

// ─── Exposure Event Queries ────────────────────────────────────────────────────

export async function insertExposureEvent(
  db: pg.Pool | pg.PoolClient,
  params: {
    flag_id: string;
    flag_key: string;
    context_key: string;
    variant: string;
  }
): Promise<ExposureEventRow> {
  const result = await db.query<ExposureEventRow>(
    `INSERT INTO exposure_events (flag_id, flag_key, context_key, variant)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [params.flag_id, params.flag_key, params.context_key, params.variant]
  );
  return result.rows[0];
}

export async function selectFlagStats(
  db: pg.Pool | pg.PoolClient,
  flag_key: string
): Promise<Array<{ variant: string; count: string }>> {
  const result = await db.query<{ variant: string; count: string }>(
    `SELECT variant, COUNT(*) as count
     FROM exposure_events
     WHERE flag_key = $1
     GROUP BY variant
     ORDER BY variant`,
    [flag_key]
  );
  return result.rows;
}
