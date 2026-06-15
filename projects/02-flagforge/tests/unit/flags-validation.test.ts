/**
 * Flags route validation unit tests (Fix 3):
 *   - variant weights must sum to 100
 *   - rule.variant must reference a key in variants
 *
 * Uses fastify.inject() with stubbed DB — no live database required.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { hash } from '@node-rs/argon2';
import crypto from 'crypto';

// ─── Constants ────────────────────────────────────────────────────────────────

const VALID_KEY = 'flags-validation-test-key-32ch!!';

let storedHash: string;
let storedLookupHash: string;

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('../../src/db/pool.js', () => ({
  getPool: () => ({}),
  closePool: vi.fn(),
}));

vi.mock('../../src/db/queries.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/db/queries.js')>();
  return {
    ...original,
    selectApiKeyByLookupHash: vi.fn(async (_pool: unknown, lookupHash: string) => {
      if (lookupHash === storedLookupHash) {
        return {
          id: 'key-id',
          name: 'test-key',
          key_hash: storedHash,
          lookup_hash: storedLookupHash,
          created_at: new Date(),
        };
      }
      return null;
    }),
    insertFlag: vi.fn(async (_db: unknown, params: Record<string, unknown>) => ({
      id: 'flag-new-id',
      key: params.key,
      name: params.name,
      description: params.description ?? null,
      flag_type: params.flag_type ?? 'boolean',
      enabled: params.enabled ?? false,
      percentage: params.percentage ?? 100,
      variants: params.variants ?? [],
      rules: params.rules ?? [],
      archived: false,
      created_at: new Date(),
      updated_at: new Date(),
    })),
    selectFlagById: vi.fn(async (_db: unknown, id: string) => {
      if (id === 'existing-flag-id') {
        return {
          id: 'existing-flag-id',
          key: 'existing-flag',
          name: 'Existing Flag',
          description: null,
          flag_type: 'multivariate' as const,
          enabled: true,
          percentage: 100,
          variants: [
            { key: 'control', value: 'original', weight: 50 },
            { key: 'treatment', value: 'variant-a', weight: 50 },
          ],
          rules: [],
          archived: false,
          created_at: new Date(),
          updated_at: new Date(),
        };
      }
      return null;
    }),
    updateFlag: vi.fn(async (_db: unknown, id: string, params: Record<string, unknown>) => ({
      id,
      key: 'existing-flag',
      name: (params.name as string) ?? 'Existing Flag',
      description: null,
      flag_type: 'multivariate' as const,
      enabled: true,
      percentage: 100,
      variants: params.variants ?? [],
      rules: params.rules ?? [],
      archived: false,
      created_at: new Date(),
      updated_at: new Date(),
    })),
    insertAuditLog: vi.fn(async () => ({
      id: 'audit-id',
      flag_id: 'flag-id',
      actor: 'test',
      action: 'create',
      before_state: null,
      after_state: {},
      created_at: new Date(),
    })),
    selectAllFlags: vi.fn(async () => []),
  };
});

vi.mock('../../src/cache/redis.js', () => ({
  getCachedFlag: vi.fn(async () => null),
  setCachedFlag: vi.fn(async () => undefined),
  invalidateFlagCache: vi.fn(async () => undefined),
  subscribeToInvalidations: vi.fn(async () => undefined),
  getPublishClient: vi.fn(),
  getSubscribeClient: vi.fn(),
  closeRedis: vi.fn(async () => undefined),
}));

vi.mock('../../src/config.js', () => ({
  config: {
    PORT: 3000,
    HOST: '0.0.0.0',
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://mock',
    REDIS_URL: undefined,
    RATE_LIMIT_MAX: 1000,
    RATE_LIMIT_WINDOW_MS: 60000,
  },
  loadConfig: vi.fn(),
}));

// ─── App factory ──────────────────────────────────────────────────────────────

async function buildTestApp(): Promise<FastifyInstance> {
  const fastify = Fastify({ logger: false });

  const { flagsRoutes } = await import('../../src/routes/flags.js');
  await fastify.register(flagsRoutes);

  return fastify;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Fix 3 — variant weight validation (POST /flags)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    storedHash = await hash(VALID_KEY);
    storedLookupHash = crypto.createHash('sha256').update(VALID_KEY).digest('hex');
    app = await buildTestApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('variant weights not summing to 100 → 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        key: 'test-mv-flag',
        name: 'Test MV Flag',
        flag_type: 'multivariate',
        enabled: true,
        percentage: 100,
        variants: [
          { key: 'control', value: 'a', weight: 30 },
          { key: 'treatment', value: 'b', weight: 30 }, // sums to 60, not 100
        ],
        rules: [],
      },
    });
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body) as { error: string; details?: Array<{ message: string }> };
    // Should contain a message about weights
    const msg = JSON.stringify(body);
    expect(msg.toLowerCase()).toMatch(/weight/);
  });

  it('variant weights summing to 100 → 201', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        key: 'test-mv-flag-valid',
        name: 'Test MV Flag Valid',
        flag_type: 'multivariate',
        enabled: true,
        percentage: 100,
        variants: [
          { key: 'control', value: 'a', weight: 50 },
          { key: 'treatment', value: 'b', weight: 50 }, // sums to 100 ✓
        ],
        rules: [],
      },
    });
    expect(res.statusCode).toBe(201);
  });

  it('no variants (boolean flag) → 201 (weight check skipped)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        key: 'test-bool-flag',
        name: 'Test Boolean Flag',
        flag_type: 'boolean',
        enabled: true,
        percentage: 100,
        variants: [],
        rules: [],
      },
    });
    expect(res.statusCode).toBe(201);
  });

  it('rule.variant not in variants → 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        key: 'test-bad-rule',
        name: 'Test Bad Rule',
        flag_type: 'multivariate',
        enabled: true,
        percentage: 100,
        variants: [
          { key: 'control', value: 'a', weight: 50 },
          { key: 'treatment', value: 'b', weight: 50 },
        ],
        rules: [
          {
            attribute: 'plan',
            operator: 'eq',
            value: 'enterprise',
            variant: 'nonexistent-variant', // not in variants
          },
        ],
      },
    });
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body) as { error: string; details?: Array<{ message: string }> };
    const msg = JSON.stringify(body);
    expect(msg.toLowerCase()).toMatch(/variant/);
  });

  it('rule.variant referencing existing variant → 201', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        key: 'test-good-rule',
        name: 'Test Good Rule',
        flag_type: 'multivariate',
        enabled: true,
        percentage: 100,
        variants: [
          { key: 'control', value: 'a', weight: 50 },
          { key: 'treatment', value: 'b', weight: 50 },
        ],
        rules: [
          {
            attribute: 'plan',
            operator: 'eq',
            value: 'enterprise',
            variant: 'treatment', // valid reference
          },
        ],
      },
    });
    expect(res.statusCode).toBe(201);
  });
});

describe('Fix 3 — variant weight validation (PATCH /flags/:id)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    storedHash = await hash(VALID_KEY);
    storedLookupHash = crypto.createHash('sha256').update(VALID_KEY).digest('hex');
    app = await buildTestApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('PATCH with variant weights not summing to 100 → 400', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/flags/existing-flag-id',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        variants: [
          { key: 'a', value: 1, weight: 40 },
          { key: 'b', value: 2, weight: 40 }, // 80 total, not 100
        ],
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it('PATCH with variant weights summing to 100 → 200', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/flags/existing-flag-id',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        variants: [
          { key: 'a', value: 1, weight: 60 },
          { key: 'b', value: 2, weight: 40 }, // 100 ✓
        ],
      },
    });
    expect(res.statusCode).toBe(200);
  });

  it('PATCH with rule.variant referencing unknown variant key → 400', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/flags/existing-flag-id',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        variants: [
          { key: 'a', value: 1, weight: 50 },
          { key: 'b', value: 2, weight: 50 },
        ],
        rules: [
          { attribute: 'x', operator: 'eq', value: 'y', variant: 'ghost' }, // 'ghost' not in variants
        ],
      },
    });
    expect(res.statusCode).toBe(400);
  });
});
