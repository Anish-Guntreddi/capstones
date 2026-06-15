import { createHash } from 'crypto';

/**
 * Deterministic sticky bucketing algorithm.
 * MUST match the server implementation in src/shared/bucketing.ts exactly.
 *
 * SHA-256 of `${flagKey}:${contextKey}`, first 8 hex chars → parseInt base-16 → mod 10000.
 * Bucket range: 0–9999. A flag with percentage P targets bucket < (P * 100).
 */
export function computeBucket(flagKey: string, contextKey: string): number {
  const hash = createHash('sha256')
    .update(`${flagKey}:${contextKey}`)
    .digest('hex');
  const hex8 = hash.slice(0, 8);
  return parseInt(hex8, 16) % 10000;
}

/**
 * Returns true if the context falls within the percentage rollout.
 * percentage is 0–100; internally mapped to bucket range 0–9999.
 */
export function isInRollout(flagKey: string, contextKey: string, percentage: number): boolean {
  if (percentage <= 0) return false;
  if (percentage >= 100) return true;
  const bucket = computeBucket(flagKey, contextKey);
  return bucket < percentage * 100;
}
