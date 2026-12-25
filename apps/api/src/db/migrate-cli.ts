import { closeDatabase, runMigrations } from './migrate.js';

async function main() {
  await runMigrations();
  console.log('Migrations applied.');
  await closeDatabase();
}

main().catch(async (error) => {
  console.error('Migration failed:', error);
  await closeDatabase().catch(() => undefined);
  process.exit(1);
});
