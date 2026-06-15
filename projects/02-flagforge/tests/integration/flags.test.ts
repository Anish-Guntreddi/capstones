/**
 * Integration tests — require DATABASE_URL and REDIS_URL to be set.
 * Skipped automatically when those env vars are absent.
 *
 * Run with:
 *   DATABASE_URL=postgresql://... REDIS_URL=redis://... npm run test:run
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { FastifyInstance } from 'fastify';
import argon2 from 'argon2';
import crypto from 'crypto';
import pg from 'pg';

const DATABASE_URL = process.env.DATABASE_URL;
const REDIS_URL = process.env.REDIS_URL;

const SKIP = !DATABASE_URL || !REDIS_URL;

describe.skipIf(SKIP)('Integration: Flag lifecycle', () => {
  let app: FastifyInstance;
  let pool: pg.Pool;
  let apiKey: string;

  beforeAll(async () => {
    // Dynamic import to avoid loading DB/Redis modules when skipped
    const { buildApp } = await import('../../src/app.js');
    app = await buildApp();
    await app.ready();

    pool = new pg.Pool({ connectionString: DATABASE_URL });

    // Insert a test API key
    apiKey = crypto.randomBytes(32).toString('hex');
    const keyHash = await argon2.hash(apiKey);
    await pool.query(
      'INSERT INTO api_keys (name, key_hash) VALUES ($1, $2)',
      ['integration-test-key', keyHash]
    );
  });

  afterAll(async () => {
    // Clean up test data
    await pool.query("DELETE FROM flags WHERE key LIKE 'integration-test-%'");
    await pool.query("DELETE FROM api_keys WHERE name = 'integration-test-key'");
    await pool.end();
    await app.close();
  });

  beforeEach(async () => {
    // Clean up any leftover flags from previous tests
    await pool.query("DELETE FROM flags WHERE key LIKE 'integration-test-%'");
  });

  it('creates a flag and evaluates it correctly', async () => {
    // 1. Create a flag
    const createRes = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${apiKey}` },
      payload: {
        key: 'integration-test-boolean',
        name: 'Integration Test Boolean',
        flag_type: 'boolean',
        enabled: true,
        percentage: 100,
      },
    });

    expect(createRes.statusCode).toBe(201);
    const created = JSON.parse(createRes.body) as { flag: { id: string; key: string } };
    expect(created.flag.key).toBe('integration-test-boolean');

    // 2. Evaluate the flag
    const evalRes = await app.inject({
      method: 'GET',
      url: '/flags/integration-test-boolean/evaluate?contextKey=test-user',
    });

    expect(evalRes.statusCode).toBe(200);
    const evaluation = JSON.parse(evalRes.body) as {
      flagKey: string;
      enabled: boolean;
      variant: string;
      value: unknown;
    };

    expect(evaluation.flagKey).toBe('integration-test-boolean');
    expect(evaluation.enabled).toBe(true);
    expect(evaluation.variant).toBe('on');
    expect(evaluation.value).toBe(true);
  });

  it('evaluates a disabled flag as off', async () => {
    await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${apiKey}` },
      payload: {
        key: 'integration-test-disabled',
        name: 'Integration Test Disabled',
        flag_type: 'boolean',
        enabled: false,
        percentage: 100,
      },
    });

    const evalRes = await app.inject({
      method: 'GET',
      url: '/flags/integration-test-disabled/evaluate?contextKey=test-user',
    });

    expect(evalRes.statusCode).toBe(200);
    const evaluation = JSON.parse(evalRes.body) as { enabled: boolean };
    expect(evaluation.enabled).toBe(false);
  });

  it('percentage rollout is deterministic', async () => {
    await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${apiKey}` },
      payload: {
        key: 'integration-test-rollout',
        name: 'Integration Test Rollout',
        flag_type: 'boolean',
        enabled: true,
        percentage: 50,
      },
    });

    // Same context key always gets the same result
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.inject({
          method: 'GET',
          url: '/flags/integration-test-rollout/evaluate?contextKey=sticky-user',
        })
      )
    );

    const evaluations = results.map((r) => (JSON.parse(r.body) as { enabled: boolean }).enabled);
    // All should be identical
    expect(new Set(evaluations).size).toBe(1);
  });

  it('multivariate flag returns correct variant based on rules', async () => {
    await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${apiKey}` },
      payload: {
        key: 'integration-test-mv',
        name: 'Integration Test MV',
        flag_type: 'multivariate',
        enabled: true,
        percentage: 100,
        variants: [
          { key: 'control', value: 'original', weight: 50 },
          { key: 'treatment', value: 'variant-a', weight: 50 },
        ],
        rules: [
          { attribute: 'plan', operator: 'eq', value: 'enterprise', variant: 'treatment' },
        ],
      },
    });

    const attributes = JSON.stringify({ plan: 'enterprise' });
    const evalRes = await app.inject({
      method: 'GET',
      url: `/flags/integration-test-mv/evaluate?contextKey=ent-user&attributes=${encodeURIComponent(attributes)}`,
    });

    expect(evalRes.statusCode).toBe(200);
    const evaluation = JSON.parse(evalRes.body) as { variant: string; value: unknown };
    expect(evaluation.variant).toBe('treatment');
    expect(evaluation.value).toBe('variant-a');
  });

  it('returns 404 for unknown flag', async () => {
    const evalRes = await app.inject({
      method: 'GET',
      url: '/flags/nonexistent-flag/evaluate?contextKey=test-user',
    });
    expect(evalRes.statusCode).toBe(404);
  });

  it('archives a flag (soft delete)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${apiKey}` },
      payload: {
        key: 'integration-test-archive',
        name: 'Integration Test Archive',
        flag_type: 'boolean',
        enabled: true,
        percentage: 100,
      },
    });
    const created = JSON.parse(createRes.body) as { flag: { id: string } };

    const deleteRes = await app.inject({
      method: 'DELETE',
      url: `/flags/${created.flag.id}`,
      headers: { authorization: `Bearer ${apiKey}` },
    });
    expect(deleteRes.statusCode).toBe(200);
    const deleted = JSON.parse(deleteRes.body) as { flag: { archived: boolean } };
    expect(deleted.flag.archived).toBe(true);
  });

  it('GET /flags/:key/stats returns exposure counts', async () => {
    await app.inject({
      method: 'POST',
      url: '/flags',
      headers: { authorization: `Bearer ${apiKey}` },
      payload: {
        key: 'integration-test-stats',
        name: 'Integration Test Stats',
        flag_type: 'boolean',
        enabled: true,
        percentage: 100,
      },
    });

    // Trigger evaluations with recordExposure=true
    await app.inject({
      method: 'GET',
      url: '/flags/integration-test-stats/evaluate?contextKey=user-1&recordExposure=true',
    });

    const statsRes = await app.inject({
      method: 'GET',
      url: '/flags/integration-test-stats/stats',
    });
    expect(statsRes.statusCode).toBe(200);
    const stats = JSON.parse(statsRes.body) as {
      flagKey: string;
      totalEvaluations: number;
      variants: Record<string, number>;
    };
    expect(stats.flagKey).toBe('integration-test-stats');
    expect(stats.totalEvaluations).toBeGreaterThanOrEqual(1);
  });
});
