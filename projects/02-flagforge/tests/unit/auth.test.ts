/**
 * Auth middleware unit tests using fastify.inject() — no live DB required.
 * We mock the DB pool to avoid real database connections.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import argon2 from 'argon2';

// ─── Mock DB to avoid real connections ───────────────────────────────────────

const VALID_KEY = 'test-valid-api-key-32-chars-xyzw';

let storedHash: string;

// We'll use vi.mock to intercept the DB module
vi.mock('../../src/db/pool.js', () => ({
  getPool: () => ({}), // returns a dummy pool object
  closePool: vi.fn(),
}));

vi.mock('../../src/db/queries.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/db/queries.js')>();
  return {
    ...original,
    selectAllApiKeys: vi.fn(async () => {
      // Return the hashed version of our valid key
      return [{ id: 'key-id', name: 'test-key', key_hash: storedHash, created_at: new Date() }];
    }),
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
    storedHash = await argon2.hash(VALID_KEY);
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
    expect(body.error).toMatch(/unauthorized/i);
  });

  it('POST /flags with wrong Bearer token returns 401', async () => {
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
  });

  it('POST /flags with missing Bearer prefix returns 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: VALID_KEY }, // no "Bearer " prefix
      payload: { key: 'test', name: 'Test' },
    });
    expect(res.statusCode).toBe(401);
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
    // GET list is public
    const { selectAllFlags } = await import('../../src/db/queries.js');
    vi.mocked(selectAllFlags).mockResolvedValueOnce([]);

    const res = await app.inject({
      method: 'GET',
      url: '/flags',
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('Security headers', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    storedHash = await argon2.hash(VALID_KEY);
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
