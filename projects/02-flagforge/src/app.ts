import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { config } from './config.js';
import { flagsRoutes } from './routes/flags.js';
import { evaluateRoutes } from './routes/evaluate.js';
import { adminRoutes } from './routes/admin.js';

export async function buildApp(): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: config.NODE_ENV !== 'test',
  });

  // ─── Security middleware ─────────────────────────────────────────────────────
  await fastify.register(helmet);

  await fastify.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW_MS,
    // Apply to all routes; write routes additionally require auth
    errorResponseBuilder: (_request, context) => ({
      error: 'Too Many Requests',
      message: `Rate limit exceeded. Retry after ${context.after}`,
      statusCode: 429,
    }),
  });

  // ─── Routes ──────────────────────────────────────────────────────────────────
  await fastify.register(flagsRoutes);
  await fastify.register(evaluateRoutes);
  await fastify.register(adminRoutes);

  // ─── Health check ─────────────────────────────────────────────────────────────
  fastify.get('/health', async (_request, reply) => {
    return reply.send({ status: 'ok', version: '1.0.0' });
  });

  return fastify;
}
