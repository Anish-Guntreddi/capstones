import type { FastifyInstance } from 'fastify';
import crypto from 'crypto';
import { hash } from '@node-rs/argon2';
import { z } from 'zod';
import { insertApiKey, selectAuditLogsByFlag } from '../db/queries.js';
import { getPool } from '../db/pool.js';
import { requireApiKey, computeLookupHash } from '../middleware/auth.js';
import { config } from '../config.js';

const CreateApiKeySchema = z.object({
  name: z.string().min(1).max(128),
});

export async function adminRoutes(fastify: FastifyInstance): Promise<void> {
  // POST /admin/api-keys — create a new API key (auth required)
  fastify.post(
    '/admin/api-keys',
    { preHandler: requireApiKey },
    async (request, reply) => {
      if (!config.DATABASE_URL) {
        return reply.status(503).send({ error: 'Database not configured' });
      }

      const parsed = CreateApiKeySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Validation failed',
          details: parsed.error.issues,
        });
      }

      try {
        const rawKey = crypto.randomBytes(32).toString('hex');
        const keyHash = await hash(rawKey);
        const lookupHash = computeLookupHash(rawKey);

        const pool = getPool();
        const row = await insertApiKey(pool, {
          name: parsed.data.name,
          key_hash: keyHash,
          lookup_hash: lookupHash,
        });

        // Return raw key once — never stored in plaintext
        return reply.status(201).send({
          id: row.id,
          name: row.name,
          key: rawKey,  // shown only on creation
          created_at: row.created_at,
        });
      } catch (err) {
        request.log.error(err, 'Failed to create API key');
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );

  // GET /admin/audit-logs/:flagId — get audit log for a flag (auth required)
  fastify.get<{ Params: { flagId: string } }>(
    '/admin/audit-logs/:flagId',
    {
      preHandler: requireApiKey,
      schema: {
        params: {
          type: 'object',
          properties: { flagId: { type: 'string' } },
          required: ['flagId'],
        },
      },
    },
    async (request, reply) => {
      if (!config.DATABASE_URL) {
        return reply.status(503).send({ error: 'Database not configured' });
      }

      const { flagId } = request.params;

      try {
        const pool = getPool();
        const logs = await selectAuditLogsByFlag(pool, flagId);
        return reply.send({ logs });
      } catch (err) {
        request.log.error(err, 'Failed to fetch audit logs');
        return reply.status(500).send({ error: 'Internal server error' });
      }
    }
  );
}
