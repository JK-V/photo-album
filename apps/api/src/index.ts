import { config } from './config.js';
import { closeDatabase, runMigrations } from './db/migrate.js';
import { startWorker, stopWorker } from './jobs/worker.js';
import { ensureDefaultStorage } from './services/storage.service.js';
import { buildServer } from './server.js';

async function main() {
  await runMigrations();
  await ensureDefaultStorage();
  const app = await buildServer();

  startWorker({
    logger: {
      info: (details, message) => app.log.info(details, message),
      error: (details, message) => app.log.error(details, message),
    },
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, 'Shutting down');
    await stopWorker();
    await app.close();
    await closeDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port: config.port, host: '0.0.0.0' });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
