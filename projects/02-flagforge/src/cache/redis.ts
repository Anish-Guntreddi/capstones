import { Redis } from 'ioredis';
import { config } from '../config.js';

const FLAG_TTL_SECONDS = 300; // 5 minutes
const INVALIDATION_CHANNEL = 'flagforge:invalidate';

let publishClient: Redis | null = null;
let subscribeClient: Redis | null = null;

function createClient(): Redis {
  if (!config.REDIS_URL) {
    throw new Error('REDIS_URL is not set');
  }
  return new Redis(config.REDIS_URL, { lazyConnect: true });
}

export function getPublishClient(): Redis {
  if (!publishClient) {
    publishClient = createClient();
  }
  return publishClient;
}

export function getSubscribeClient(): Redis {
  if (!subscribeClient) {
    subscribeClient = createClient();
  }
  return subscribeClient;
}

export async function closeRedis(): Promise<void> {
  if (publishClient) {
    await publishClient.quit();
    publishClient = null;
  }
  if (subscribeClient) {
    await subscribeClient.quit();
    subscribeClient = null;
  }
}

// ─── Cache helpers ─────────────────────────────────────────────────────────────

function flagCacheKey(key: string): string {
  return `flagforge:flag:${key}`;
}

export async function getCachedFlag(key: string): Promise<string | null> {
  const redis = getPublishClient();
  return redis.get(flagCacheKey(key));
}

export async function setCachedFlag(key: string, value: string): Promise<void> {
  const redis = getPublishClient();
  await redis.setex(flagCacheKey(key), FLAG_TTL_SECONDS, value);
}

export async function invalidateFlagCache(key: string): Promise<void> {
  const redis = getPublishClient();
  await redis.del(flagCacheKey(key));
  await redis.publish(INVALIDATION_CHANNEL, key);
}

export async function subscribeToInvalidations(
  handler: (flagKey: string) => void
): Promise<void> {
  const sub = getSubscribeClient();
  await sub.subscribe(INVALIDATION_CHANNEL);
  sub.on('message', (_channel: string, message: string) => {
    handler(message);
  });
}
