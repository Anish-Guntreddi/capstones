import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  insertFlag,
  selectAllFlags,
  selectFlagById,
  updateFlag,
  archiveFlag,
  insertAuditLog,
} from '../db/queries.js';
import { getPool } from '../db/pool.js';
import { invalidateFlagCache } from '../cache/redis.js';
import { requireApiKey } from '../middleware/auth.js';
import { config } from '../config.js';

// ─── Validation Schemas ────────────────────────────────────────────────────────

const VariantSchema = z.object({
  key: z.string().min(1),
  value: z.unknown().default(null),
  weight: z.number().min(0).max(100),
});

const RuleSchema = z.object({
  attribute: z.string().min(1),
  operator: z.enum(['eq', 'in', 'gt', 'contains']),
  value: z.unknown().default(null),
  variant: z.string().optional(),
});

/**
 * Shared refinements for flag variant/rule validation (Fix 3):
 *   1. When variants is non-empty, weights must sum to 100.
 *   2. Every rule.variant must reference a key that exists in variants.
 */
export function variantWeightsSumTo100(variants: Array<{ weight: number }>): boolean {
  if (variants.length === 0) return true;
  const total = variants.reduce((sum, v) => sum + v.weight, 0);
  return Math.abs(total - 100) < 0.001; // tolerance for floating-point
}

export function ruleVariantsExistInVariants(
  variants: Array<{ key: string }>,
  rules: Array<{ variant?: string }>
): boolean {
  const variantKeys = new Set(variants.map((v) => v.key));
  for (const rule of rules) {
    if (rule.variant !== undefined && !variantKeys.has(rule.variant)) {
      return false;
    }
  }
  return true;
}

/**
 * Validate the MERGED effective state of a PATCH against the existing flag.
 *
 * PATCH merges the payload over the stored flag, so a partial update (only
 * `variants`, or only `rules`) can create an inconsistent flag that a
 * schema-level refine — which only sees the payload — cannot detect. This
 * resolves the effective variants/rules (payload value if provided, else the
 * existing value) and applies the same two invariants enforced at create time.
 */
export function validateMergedFlagState(
  payload: {
    variants?: Array<{ key: string; weight: number }> | undefined;
    rules?: Array<{ variant?: string }> | undefined;
  },
  existing: {
    variants?: Array<{ key: string; weight: number }> | null;
    rules?: Array<{ variant?: string }> | null;
  }
): { ok: true } | { ok: false; error: string } {
  const variants = payload.variants ?? existing.variants ?? [];
  const rules = payload.rules ?? existing.rules ?? [];
  if (!variantWeightsSumTo100(variants)) {
    return { ok: false, error: 'Variant weights must sum to 100' };
  }
  if (!ruleVariantsExistInVariants(variants, rules)) {
    return { ok: false, error: 'A rule references a variant that does not exist' };
  }
  return { ok: true };
}

const CreateFlagSchema = z
  .object({
    key: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-z0-9-_]+$/, 'Key must be lowercase alphanumeric with dashes/underscores'),
    name: z.string().min(1).max(256),
    description: z.string().max(1024).optional().nullable(),
    flag_type: z.enum(['boolean', 'multivariate']).default('boolean'),
    enabled: z.boolean().default(false),
    percentage: z.number().min(0).max(100).default(100),
    variants: z.array(VariantSchema).default([]),
    rules: z.array(RuleSchema).default([]),
  })
  .refine(
    (d) => variantWeightsSumTo100(d.variants),
    { message: 'Variant weights must sum to 100', path: ['variants'] }
  )
  .refine(
    (d) => ruleVariantsExistInVariants(d.variants, d.rules),
    { message: 'Each rule.variant must reference a key defined in variants', path: ['rules'] }
  );

const UpdateFlagSchema = z
  .object({
    name: z.string().min(1).max(256).optional(),
    description: z.string().max(1024).optional().nullable(),
    enabled: z.boolean().optional(),
    percentage: z.number().min(0).max(100).optional(),
    variants: z.array(VariantSchema).optional(),
    rules: z.array(RuleSchema).optional(),
  })
  .refine(
    (d) => d.variants === undefined || variantWeightsSumTo100(d.variants),
    { message: 'Variant weights must sum to 100', path: ['variants'] }
  )
  .refine(
    (d) =>
      d.variants === undefined ||
      d.rules === undefined ||
      ruleVariantsExistInVariants(d.variants, d.rules),
    { message: 'Each rule.variant must reference a key defined in variants', path: ['rules'] }
  );

// ─── Route registration ────────────────────────────────────────────────────────

export async function flagsRoutes(fastify: FastifyInstance): Promise<void> {
  // GET /flags — list all flags (public)
  fastify.get('/flags', async (request, reply) => {
    if (!config.DATABASE_URL) {
      return reply.status(503).send({ error: 'Database not configured' });
    }

    const includeArchived =
      (request.query as Record<string, string>).archived === 'true';

    try {
      const pool = getPool();
      const flags = await selectAllFlags(pool, includeArchived);
      return reply.send({ flags });
    } catch (err) {
      request.log.error(err, 'Failed to list flags');
      return reply.status(500).send({ error: 'Internal server error' });
    }
  });

  // POST /flags — create a flag (auth required)
  fastify.post(
    '/flags',
    { preHandler: requireApiKey },
    async (request, reply) => {
      if (!config.DATABASE_URL) {
        return reply.status(503).send({ error: 'Database not configured' });
      }

      const parsed = CreateFlagSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Validation failed',
          details: parsed.error.issues,
        });
      }

      const data = parsed.data;
      const actor = (request as typeof request & { actor?: string }).actor ?? 'unknown';

      try {
        const pool = getPool();
        const flag = await insertFlag(pool, {
          key: data.key,
          name: data.name,
          description: data.description ?? null,
          flag_type: data.flag_type,
          enabled: data.enabled,
          percentage: data.percentage,
          variants: data.variants as import('../db/queries.js').VariantDefinition[],
          rules: data.rules as import('../db/queries.js').RuleDefinition[],
        });

        await insertAuditLog(pool, {
          flag_id: flag.id,
          actor,
          action: 'create',
          before_state: null,
          after_state: flag,
        });

        return reply.status(201).send({ flag });
      } catch (err: unknown) {
        const pgErr = err as { code?: string };
        if (pgErr?.code === '23505') {
          return reply.status(409).send({ error: `Flag key '${data.key}' already exists` });
        }
        request.log.error(err, 'Failed to create flag');
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );

  // GET /flags/:id — get a single flag by ID (public)
  fastify.get<{ Params: { id: string } }>(
    '/flags/:id',
    {
      schema: {
        params: {
          type: 'object',
          properties: { id: { type: 'string' } },
          required: ['id'],
        },
      },
    },
    async (request, reply) => {
      if (!config.DATABASE_URL) {
        return reply.status(503).send({ error: 'Database not configured' });
      }

      const { id } = request.params;

      try {
        const pool = getPool();
        const flag = await selectFlagById(pool, id);
        if (!flag) {
          return reply.status(404).send({ error: `Flag '${id}' not found` });
        }
        return reply.send({ flag });
      } catch (err) {
        request.log.error(err, 'Failed to get flag');
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );

  // PATCH /flags/:id — update a flag (auth required)
  fastify.patch<{ Params: { id: string } }>(
    '/flags/:id',
    {
      preHandler: requireApiKey,
      schema: {
        params: {
          type: 'object',
          properties: { id: { type: 'string' } },
          required: ['id'],
        },
      },
    },
    async (request, reply) => {
      if (!config.DATABASE_URL) {
        return reply.status(503).send({ error: 'Database not configured' });
      }

      const { id } = request.params;
      const parsed = UpdateFlagSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Validation failed',
          details: parsed.error.issues,
        });
      }

      const actor = (request as typeof request & { actor?: string }).actor ?? 'unknown';

      try {
        const pool = getPool();
        const before = await selectFlagById(pool, id);
        if (!before) {
          return reply.status(404).send({ error: `Flag '${id}' not found` });
        }

        // Validate the merged effective state (a partial PATCH can otherwise
        // orphan rules or break weight sums that the schema refine can't see).
        const merged = validateMergedFlagState(parsed.data, {
          variants: before.variants as Array<{ key: string; weight: number }> | null,
          rules: before.rules as Array<{ variant?: string }> | null,
        });
        if (!merged.ok) {
          return reply.status(400).send({ error: merged.error });
        }

        const updated = await updateFlag(pool, id, {
          ...parsed.data,
          variants: parsed.data.variants as import('../db/queries.js').VariantDefinition[] | undefined,
          rules: parsed.data.rules as import('../db/queries.js').RuleDefinition[] | undefined,
        });
        if (!updated) {
          return reply.status(404).send({ error: `Flag '${id}' not found` });
        }

        await insertAuditLog(pool, {
          flag_id: id,
          actor,
          action: 'update',
          before_state: before,
          after_state: updated,
        });

        // Invalidate Redis cache if Redis is configured
        if (config.REDIS_URL) {
          await invalidateFlagCache(updated.key).catch((err) =>
            request.log.error(err, 'Failed to invalidate cache')
          );
        }

        return reply.send({ flag: updated });
      } catch (err) {
        request.log.error(err, 'Failed to update flag');
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );

  // DELETE /flags/:id — archive a flag (auth required)
  fastify.delete<{ Params: { id: string } }>(
    '/flags/:id',
    {
      preHandler: requireApiKey,
      schema: {
        params: {
          type: 'object',
          properties: { id: { type: 'string' } },
          required: ['id'],
        },
      },
    },
    async (request, reply) => {
      if (!config.DATABASE_URL) {
        return reply.status(503).send({ error: 'Database not configured' });
      }

      const { id } = request.params;
      const actor = (request as typeof request & { actor?: string }).actor ?? 'unknown';

      try {
        const pool = getPool();
        const before = await selectFlagById(pool, id);
        if (!before) {
          return reply.status(404).send({ error: `Flag '${id}' not found` });
        }

        const archived = await archiveFlag(pool, id);
        if (!archived) {
          return reply.status(404).send({ error: `Flag '${id}' not found` });
        }

        await insertAuditLog(pool, {
          flag_id: id,
          actor,
          action: 'archive',
          before_state: before,
          after_state: archived,
        });

        if (config.REDIS_URL) {
          await invalidateFlagCache(archived.key).catch((err) =>
            request.log.error(err, 'Failed to invalidate cache')
          );
        }

        return reply.send({ flag: archived });
      } catch (err) {
        request.log.error(err, 'Failed to archive flag');
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );
}
