/**
 * Auth middleware unit tests using fastify.inject() — no live DB required.
 * We mock the DB pool to avoid real database connections.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { hash } from '@node-rs/argon2';
import crypto from 'crypto';

// ─── Mock DB to avoid real connections ───────────────────────────────────────

const VALID_KEY = 'test-valid-api-key-32-chars-xyzw';

let storedHash: string;
let storedLookupHash: string;

// We'll use vi.mock to intercept the DB module
vi.mock('../../src/db/pool.js', () => ({
  getPool: () => ({}), // returns a dummy pool object
  closePool: vi.fn(),
}));

vi.mock('../../src/db/queries.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/db/queries.js')>();
  return {
    ...original,
    selectApiKeyByLookupHash: vi.fn(async (_pool: unknown, lookupHash: string) => {
      // Only return the row when the lookup_hash matches our valid key's hash
      if (lookupHash === storedLookupHash) {
        return { id: 'key-id', name: 'test-key', key_hash: storedHash, lookup_hash: storedLookupHash, created_at: new Date() };
      }
      return null;
    }),
    selectAllApiKeys: vi.fn(async () => {
      return [{ id: 'key-id', name: 'test-key', key_hash: storedHash, lookup_hash: storedLookupHash, created_at: new Date() }];
    }),
    selectAllFlags: vi.fn(async () => []),
    insertFlag: vi.fn(async (_db: unknown, params: Record<string, unknown>) => ({
      id: 'flag-id',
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
    insertAuditLog: vi.fn(async () => ({
      id: 'audit-id',
      flag_id: 'flag-id',
      actor: 'test',
      action: 'create',
      before_state: null,
      after_state: {},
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

// Also mock config to ensure DATABASE_URL is set so routes proceed past the early return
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
  loadConfig: vi.fn(() => ({
    PORT: 3000,
    HOST: '0.0.0.0',
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://mock',
    REDIS_URL: undefined,
    RATE_LIMIT_MAX: 1000,
    RATE_LIMIT_WINDOW_MS: 60000,
  })),
}));

// ─── App factory for tests ────────────────────────────────────────────────────

async function buildTestApp(): Promise<FastifyInstance> {
  const fastify = Fastify({ logger: false });

  await fastify.register(helmet);
  await fastify.register(rateLimit, {
    max: 1000,
    timeWindow: 60_000,
  });

  const { flagsRoutes } = await import('../../src/routes/flags.js');
  const { adminRoutes } = await import('../../src/routes/admin.js');

  await fastify.register(flagsRoutes);
  await fastify.register(adminRoutes);

  fastify.get('/health', async (_req, reply) => reply.send({ status: 'ok' }));

  return fastify;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Auth middleware — unauthenticated write requests', () => {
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

  it('POST /flags without Authorization header returns 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      payload: {
        key: 'test-flag',
        name: 'Test',
        flag_type: 'boolean',
        enabled: true,
      },
    });
    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body) as { error: string };
    // Fix 2: standardized 401 body
    expect(body.error).toBe('unauthorized');
  });

  it('POST /flags with wrong Bearer token returns 401 with generic body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: 'Bearer wrong-key-entirely' },
      payload: {
        key: 'test-flag',
        name: 'Test',
        flag_type: 'boolean',
        enabled: true,
      },
    });
    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body) as { error: string };
    // Fix 2: standardized 401 body — same for missing/invalid
    expect(body.error).toBe('unauthorized');
  });

  it('POST /flags with missing Bearer prefix returns 401 with generic body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: VALID_KEY }, // no "Bearer " prefix
      payload: { key: 'test', name: 'Test' },
    });
    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.body) as { error: string };
    expect(body.error).toBe('unauthorized');
  });

  it('PATCH /flags/:id without auth returns 401', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/flags/some-id',
      payload: { enabled: true },
    });
    expect(res.statusCode).toBe(401);
  });

  it('DELETE /flags/:id without auth returns 401', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/flags/some-id',
    });
    expect(res.statusCode).toBe(401);
  });

  it('POST /admin/api-keys without auth returns 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/api-keys',
      payload: { name: 'my-key' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('POST /flags with valid Bearer token returns 201', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: {
        key: 'test-flag',
        name: 'Test Flag',
        flag_type: 'boolean',
        enabled: true,
        percentage: 100,
      },
    });
    // 201 means auth passed; DB mock returns a flag
    expect(res.statusCode).toBe(201);
    const body = JSON.parse(res.body) as { flag: { key: string } };
    expect(body.flag.key).toBe('test-flag');
  });

  it('GET /health is public (no auth needed)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
    });
    expect(res.statusCode).toBe(200);
  });

  it('GET /flags is public (no auth needed)', async () => {
    // GET list is public — selectAllFlags is already mocked to return []
    const res = await app.inject({
      method: 'GET',
      url: '/flags',
    });
    expect(res.statusCode).toBe(200);
  });

  // Fix 2 regression: verify lookup is done by lookup_hash (O(1)), not scanning all rows
  it('auth uses selectApiKeyByLookupHash (O(1) lookup), not scan of all keys', async () => {
    const { selectApiKeyByLookupHash } = await import('../../src/db/queries.js');
    const { selectAllApiKeys } = await import('../../src/db/queries.js');

    // Reset call counts
    vi.clearAllMocks();

    await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${VALID_KEY}` },
      payload: { key: 'lookup-test', name: 'Lookup Test', flag_type: 'boolean', enabled: true },
    });

    // selectApiKeyByLookupHash should have been called; selectAllApiKeys should NOT be called for auth
    expect(selectApiKeyByLookupHash).toHaveBeenCalled();
    // selectAllApiKeys is NOT used in the auth path
    expect(selectAllApiKeys).not.toHaveBeenCalled();
  });
});

describe('Security headers', () => {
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

  it('helmet sets X-Content-Type-Options header', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('helmet sets X-Frame-Options header', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.headers['x-frame-options']).toBeDefined();
  });
});
