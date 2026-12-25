import Fastify from 'fastify';
import cors from '@fastify/cors';
import { sql } from 'drizzle-orm';
import { config } from './config.js';
import { db } from './db/client.js';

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
  });

  app.get('/api/health', async () => {
    await db.execute(sql`select 1`);
    return {
      status: 'ok',
      service: 'lumina-api',
      time: new Date().toISOString(),
    };
  });

  return app;
}
