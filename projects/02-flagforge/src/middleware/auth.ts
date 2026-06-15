import type { FastifyRequest, FastifyReply } from 'fastify';
import crypto from 'crypto';
import { verify } from '@node-rs/argon2';
import { selectApiKeyByLookupHash } from '../db/queries.js';
import { getPool } from '../db/pool.js';

/**
 * Compute the SHA-256 lookup hash for a raw API key.
 * This is used as an O(1) index to fetch the single argon2 candidate row.
 * The raw key is high-entropy random, so SHA-256 is safe here.
 */
export function computeLookupHash(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

/**
 * Verify an API key against the database.
 * Returns true if a matching key is found and verified, false otherwise.
 * Attaches `request.actor` on success.
 *
 * Steps:
 *   1. Compute SHA-256 of the raw key to find the candidate row in O(1).
 *   2. Verify with argon2 — the actual verification secret.
 */
export async function verifyApiKey(
  rawKey: string,
  request: FastifyRequest
): Promise<boolean> {
  const lookupHash = computeLookupHash(rawKey);
  const pool = getPool();
  const row = await selectApiKeyByLookupHash(pool, lookupHash);
  if (!row) {
    return false;
  }
  const matches = await verify(row.key_hash, rawKey);
  if (matches) {
    (request as FastifyRequest & { actor: string }).actor = row.name;
    return true;
  }
  return false;
}

const UNAUTHORIZED_BODY = { error: 'unauthorized' };

export async function requireApiKey(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return reply.status(401).send(UNAUTHORIZED_BODY);
  }

  const rawKey = authHeader.slice('Bearer '.length).trim();
  if (!rawKey) {
    return reply.status(401).send(UNAUTHORIZED_BODY);
  }

  try {
    const ok = await verifyApiKey(rawKey, request);
    if (!ok) {
      return reply.status(401).send(UNAUTHORIZED_BODY);
    }
  } catch (err) {
    request.log.error(err, 'Auth middleware error');
    return reply.status(500).send({ error: 'Internal server error' });
  }
}
