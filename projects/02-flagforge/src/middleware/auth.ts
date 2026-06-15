import type { FastifyRequest, FastifyReply } from 'fastify';
import argon2 from 'argon2';
import { selectAllApiKeys } from '../db/queries.js';
import { getPool } from '../db/pool.js';

export async function requireApiKey(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return reply.status(401).send({ error: 'Unauthorized: missing Bearer token' });
  }

  const rawKey = authHeader.slice('Bearer '.length).trim();
  if (!rawKey) {
    return reply.status(401).send({ error: 'Unauthorized: empty token' });
  }

  try {
    const pool = getPool();
    const keys = await selectAllApiKeys(pool);

    for (const row of keys) {
      const matches = await argon2.verify(row.key_hash, rawKey);
      if (matches) {
        // Attach actor name for audit log
        (request as FastifyRequest & { actor: string }).actor = row.name;
        return;
      }
    }

    return reply.status(401).send({ error: 'Unauthorized: invalid token' });
  } catch (err) {
    request.log.error(err, 'Auth middleware error');
    return reply.status(500).send({ error: 'Internal server error' });
  }
}
