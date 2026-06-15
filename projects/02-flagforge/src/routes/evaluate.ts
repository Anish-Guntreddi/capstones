import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { selectFlagByKey } from '../db/queries.js';
import type { FlagRow, RuleDefinition, VariantDefinition } from '../db/queries.js';
import { getPool } from '../db/pool.js';
import { getCachedFlag, setCachedFlag } from '../cache/redis.js';
import { computeBucket, isInRollout } from '../shared/bucketing.js';
import { insertExposureEvent } from '../db/queries.js';
import { config } from '../config.js';
import { verifyApiKey } from '../middleware/auth.js';

const EvaluateContextSchema = z.object({
  contextKey: z.string().min(1),
  attributes: z.record(z.unknown()).default({}),
  recordExposure: z.boolean().default(false),
});

type EvaluateContext = z.infer<typeof EvaluateContextSchema>;

// ─── Condition evaluation ──────────────────────────────────────────────────────

function evaluateCondition(
  rule: RuleDefinition,
  attributes: Record<string, unknown>
): boolean {
  const attrValue = attributes[rule.attribute];

  switch (rule.operator) {
    case 'eq':
      return attrValue === rule.value;
    case 'in':
      return Array.isArray(rule.value) && rule.value.includes(attrValue);
    case 'gt':
      return typeof attrValue === 'number' &&
        typeof rule.value === 'number' &&
        attrValue > rule.value;
    case 'contains':
      return typeof attrValue === 'string' &&
        typeof rule.value === 'string' &&
        attrValue.includes(rule.value);
    default:
      return false;
  }
}

// ─── Flag evaluation ───────────────────────────────────────────────────────────

export interface EvaluationResult {
  flagKey: string;
  enabled: boolean;
  variant: string;
  value: unknown;
}

export function evaluateFlag(
  flag: FlagRow,
  ctx: EvaluateContext
): EvaluationResult {
  const base: EvaluationResult = {
    flagKey: flag.key,
    enabled: false,
    variant: 'off',
    value: false,
  };

  if (!flag.enabled || flag.archived) {
    return base;
  }

  // Check attribute rules first (rules override percentage)
  const rules: RuleDefinition[] = Array.isArray(flag.rules) ? flag.rules : [];
  for (const rule of rules) {
    if (evaluateCondition(rule, ctx.attributes)) {
      if (flag.flag_type === 'boolean') {
        return { flagKey: flag.key, enabled: true, variant: 'on', value: true };
      }
      // multivariate: rule points to a specific variant
      if (rule.variant) {
        const variants: VariantDefinition[] = Array.isArray(flag.variants) ? flag.variants : [];
        const v = variants.find((vd) => vd.key === rule.variant);
        if (v) {
          return { flagKey: flag.key, enabled: true, variant: v.key, value: v.value };
        }
      }
    }
  }

  // Percentage rollout
  const inRollout = isInRollout(flag.key, ctx.contextKey, flag.percentage);
  if (!inRollout) {
    return base;
  }

  if (flag.flag_type === 'boolean') {
    return { flagKey: flag.key, enabled: true, variant: 'on', value: true };
  }

  // Multivariate: assign variant by bucket within rollout
  const variants: VariantDefinition[] = Array.isArray(flag.variants) ? flag.variants : [];
  if (variants.length === 0) {
    return base;
  }

  const bucket = computeBucket(flag.key, ctx.contextKey);
  // Normalize bucket to 0–9999 within rollout range
  let cumulative = 0;
  const rolloutBuckets = flag.percentage * 100; // e.g. 50% → 5000 buckets
  const positionInRollout = bucket % rolloutBuckets;

  for (const v of variants) {
    cumulative += v.weight * rolloutBuckets / 100;
    if (positionInRollout < cumulative) {
      return { flagKey: flag.key, enabled: true, variant: v.key, value: v.value };
    }
  }

  // Fallback to last variant
  const last = variants[variants.length - 1];
  return { flagKey: flag.key, enabled: true, variant: last.key, value: last.value };
}

// ─── Route registration ────────────────────────────────────────────────────────

export async function evaluateRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get<{
    Params: { key: string };
    Querystring: Record<string, unknown>;
    Body: unknown;
  }>(
    '/flags/:key/evaluate',
    {
      schema: {
        params: {
          type: 'object',
          properties: { key: { type: 'string' } },
          required: ['key'],
        },
      },
    },
    async (request, reply) => {
      const { key } = request.params as { key: string };
      const query = request.query as Record<string, string>;

      // Parse and validate `attributes` — return 400 on malformed JSON (Fix 3)
      let parsedAttributes: Record<string, unknown> = {};
      if (query.attributes !== undefined) {
        try {
          const parsed = JSON.parse(query.attributes) as unknown;
          if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            return reply.status(400).send({ error: 'Invalid attributes: must be a JSON object' });
          }
          parsedAttributes = parsed as Record<string, unknown>;
        } catch {
          return reply.status(400).send({ error: 'Invalid attributes: malformed JSON' });
        }
      }

      // Parse context from query params or body
      const rawContext = {
        contextKey: query.contextKey ?? 'anonymous',
        attributes: parsedAttributes,
        recordExposure: query.recordExposure === 'true',
      };

      const ctxResult = EvaluateContextSchema.safeParse(rawContext);
      if (!ctxResult.success) {
        return reply.status(400).send({ error: 'Invalid context', details: ctxResult.error.issues });
      }
      const ctx = ctxResult.data;

      // Fix 1: recordExposure=true requires a valid API key (same auth as write routes)
      if (ctx.recordExposure) {
        const authHeader = request.headers.authorization;
        const rawKey = authHeader?.startsWith('Bearer ')
          ? authHeader.slice('Bearer '.length).trim()
          : '';
        if (!rawKey) {
          return reply.status(401).send({ error: 'unauthorized' });
        }
        try {
          const ok = await verifyApiKey(rawKey, request);
          if (!ok) {
            return reply.status(401).send({ error: 'unauthorized' });
          }
        } catch (err) {
          request.log.error(err, 'Auth error during exposure check');
          return reply.status(500).send({ error: 'Internal server error' });
        }
      }

      // Try cache first (only available when DB/Redis are configured)
      let flag: FlagRow | null = null;

      if (config.DATABASE_URL && config.REDIS_URL) {
        try {
          const cached = await getCachedFlag(key);
          if (cached) {
            flag = JSON.parse(cached) as FlagRow;
          }
        } catch {
          // cache miss — fall through to DB
        }
      }

      if (!flag && config.DATABASE_URL) {
        try {
          const pool = getPool();
          flag = await selectFlagByKey(pool, key);
          if (flag && config.REDIS_URL) {
            await setCachedFlag(key, JSON.stringify(flag)).catch(() => undefined);
          }
        } catch (err) {
          request.log.error(err, 'DB error during evaluate');
          return reply.status(503).send({ error: 'Service unavailable' });
        }
      }

      if (!flag) {
        return reply.status(404).send({ error: 'Flag not found' });
      }

      const result = evaluateFlag(flag, ctx);

      // Record exposure event asynchronously
      if (ctx.recordExposure && config.DATABASE_URL) {
        const pool = getPool();
        insertExposureEvent(pool, {
          flag_id: flag.id,
          flag_key: flag.key,
          context_key: ctx.contextKey,
          variant: result.variant,
        }).catch((err) => request.log.error(err, 'Failed to record exposure'));
      }

      // Return only DB-sourced / computed fields — never reflect raw user input
      return reply.send({
        flagKey: flag.key,
        enabled: result.enabled,
        variant: result.variant,
        value: result.value,
      });
    }
  );

  fastify.get<{ Params: { key: string } }>(
    '/flags/:key/stats',
    {
      schema: {
        params: {
          type: 'object',
          properties: { key: { type: 'string' } },
          required: ['key'],
        },
      },
    },
    async (request, reply) => {
      if (!config.DATABASE_URL) {
        return reply.status(503).send({ error: 'Database not configured' });
      }

      const { key } = request.params;
      const pool = getPool();

      try {
        const [flag, stats] = await Promise.all([
          selectFlagByKey(pool, key),
          import('../db/queries.js').then((q) => q.selectFlagStats(pool, key)),
        ]);

        if (!flag) {
          return reply.status(404).send({ error: `Flag '${key}' not found` });
        }

        const counts = Object.fromEntries(stats.map((r) => [r.variant, Number(r.count)]));
        return reply.send({
          flagKey: key,
          totalEvaluations: stats.reduce((sum, r) => sum + Number(r.count), 0),
          variants: counts,
        });
      } catch (err) {
        request.log.error(err, 'Stats query error');
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );
}
