import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import { sql } from 'drizzle-orm';
import { ZodError } from 'zod';
import { config } from './config.js';
import { db } from './db/client.js';
import { HttpError } from './lib/http-error.js';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES } from './lib/file-types.js';
import { assetRoutes } from './routes/assets.routes.js';
import { statsRoutes } from './routes/stats.routes.js';
import { storageRoutes } from './routes/storage.routes.js';

export async function buildServer() {
  const app = Fastify({
    logger: config.isProduction
      ? { level: 'info' }
      : {
          level: 'info',
          transport: {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
          },
        },
  });

  await app.register(cors, {
    origin: config.webOrigin,
    credentials: true,
    exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length', 'Content-Disposition'],
  });

  await app.register(multipart, {
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: MAX_UPLOAD_FILES,
      fields: 10,
      parts: 20,
      fieldSize: 1024 * 1024,
    },
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        message: error.issues[0]?.message ?? 'Invalid request data',
        code: 'VALIDATION_ERROR',
        issues: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({ message: error.message, code: error.code });
    }
    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({
        message: (error as Error).message || 'Invalid request',
        code: 'REQUEST_ERROR',
      });
    }
    request.log.error(error);
    return reply.code(500).send({ message: 'Internal server error', code: 'INTERNAL_ERROR' });
  });

  app.get('/api/health', async () => {
    await db.execute(sql`select 1`);
    return {
      status: 'ok',
      service: 'lumina-api',
      time: new Date().toISOString(),
    };
  });

  await app.register(storageRoutes);
  await app.register(statsRoutes);
  await app.register(assetRoutes);

  return app;
}
