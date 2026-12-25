import path from 'node:path';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { config } from '../config.js';
import { db, sqlClient } from './client.js';

export async function runMigrations(): Promise<void> {
  await migrate(db, { migrationsFolder: path.resolve(config.drizzleDir) });
}

export async function closeDatabase(): Promise<void> {
  await sqlClient.end({ timeout: 5 });
}
