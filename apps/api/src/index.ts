import { config } from './config.js';
import { closeDatabase, runMigrations } from './db/migrate.js';
import { ensureDefaultStorage } from './services/storage.service.js';
import { buildServer } from './server.js';

async function main() {
  await runMigrations();
  await ensureDefaultStorage();
  const app = await buildServer();

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down');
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
