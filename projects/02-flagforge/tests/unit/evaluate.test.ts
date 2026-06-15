/**
 * Evaluate route unit tests using fastify.inject() — no live DB required.
 *
 * Covers:
 *   Fix 1: recordExposure=true requires a valid API key (401 without, 200 with)
 *   Fix 3: malformed attributes → 400
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { hash } from '@node-rs/argon2';
import crypto from 'crypto';

// ─── Constants ────────────────────────────────────────────────────────────────

const VALID_KEY = 'eval-test-valid-api-key-32chars!!';

let storedHash: string;
let storedLookupHash: string;

// A minimal flag row returned by the mock DB
const MOCK_FLAG = {
  id: 'flag-eval-id',
  key: 'test-flag',
  name: 'Test Flag',
  description: null,
  flag_type: 'boolean' as const,
  enabled: true,
  percentage: 100,
  variants: [],
  rules: [],
  archived: false,
  created_at: new Date(),
  updated_at: new Date(),
};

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
    selectFlagByKey: vi.fn(async (_pool: unknown, key: string) => {
      if (key === 'test-flag') return MOCK_FLAG;
      return null;
    }),
    insertExposureEvent: vi.fn(async () => ({
      id: 'exp-id',
      flag_id: MOCK_FLAG.id,
      flag_key: MOCK_FLAG.key,
      context_key: 'test-user',
      variant: 'on',
      created_at: new Date(),
    })),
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

  const { evaluateRoutes } = await import('../../src/routes/evaluate.js');
  await fastify.register(evaluateRoutes);

  return fastify;
}

// ─── Fix 1: recordExposure auth gate ──────────────────────────────────────────

describe('Fix 1 — recordExposure=true requires auth', () => {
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

  it('recordExposure=true without Authorization header → 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/flags/test-flag/evaluate?contextKey=user-1&recordExposure=true',
    });
    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body) as { error: string };
    expect(body.error).toBe('unauthorized');
  });

  it('recordExposure=true with invalid Bearer token → 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/flags/test-flag/evaluate?contextKey=user-1&recordExposure=true',
      headers: { authorization: 'Bearer this-is-not-a-valid-key' },
    });
    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body) as { error: string };
    expect(body.error).toBe('unauthorized');
  });

  it('recordExposure=true with valid Bearer token → 200', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/flags/test-flag/evaluate?contextKey=user-1&recordExposure=true',
      headers: { authorization: `Bearer ${VALID_KEY}` },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as { flagKey: string; enabled: boolean };
    expect(body.flagKey).toBe('test-flag');
    expect(body.enabled).toBe(true);
  });

  it('recordExposure absent → 200 with no auth (public read)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/flags/test-flag/evaluate?contextKey=user-1',
    });
    expect(res.statusCode).toBe(200);
  });

  it('recordExposure=false → 200 with no auth (public read)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/flags/test-flag/evaluate?contextKey=user-1&recordExposure=false',
    });
    expect(res.statusCode).toBe(200);
  });
});

// ─── Fix 3: malformed attributes → 400 ───────────────────────────────────────

describe('Fix 3 — malformed attributes → 400', () => {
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

  it('malformed JSON in attributes → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/flags/test-flag/evaluate?contextKey=user-1&attributes={not:valid',
    });
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body) as { error: string };
    expect(body.error).toMatch(/malformed JSON/i);
  });

  it('attributes as a JSON array (not object) → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/flags/test-flag/evaluate?contextKey=user-1&attributes=${encodeURIComponent('[1,2,3]')}`,
    });
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body) as { error: string };
    expect(body.error).toMatch(/JSON object/i);
  });

  it('attributes as a JSON string (not object) → 400', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/flags/test-flag/evaluate?contextKey=user-1&attributes=${encodeURIComponent('"hello"')}`,
    });
    expect(res.statusCode).toBe(400);
  });

  it('valid JSON object in attributes → 200', async () => {
    const attrs = JSON.stringify({ plan: 'enterprise' });
    const res = await app.inject({
      method: 'GET',
      url: `/flags/test-flag/evaluate?contextKey=user-1&attributes=${encodeURIComponent(attrs)}`,
    });
    expect(res.statusCode).toBe(200);
  });

  it('no attributes param → 200 (no coercion needed)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/flags/test-flag/evaluate?contextKey=user-1',
    });
    expect(res.statusCode).toBe(200);
  });
});
