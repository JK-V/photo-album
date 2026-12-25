import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

const thisDir = path.dirname(fileURLToPath(import.meta.url));
export const apiRoot = path.resolve(thisDir, '..');
export const repoRoot = path.resolve(apiRoot, '../..');

loadEnv({ path: path.join(repoRoot, '.env') });

const booleanString = z
  .string()
  .optional()
  .transform((value) => value?.toLowerCase() === 'true');

const envSchema = z.object({
  NODE_ENV: z.string().default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  STORAGE_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'STORAGE_ENCRYPTION_KEY must be 64 hex characters (32 bytes)'),
  LOCAL_STORAGE_DIR: z.string().default('./data/storage'),
  AUTO_SHIFT_INTERVAL_HOURS: z.coerce.number().positive().default(24),
  DISABLE_AUTO_SHIFT: booleanString,
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n');
  throw new Error(`Invalid environment configuration:\n${details}\n\nCopy .env.example to .env and fill in the values.`);
}

const env = parsed.data;

export const config = {
  nodeEnv: env.NODE_ENV,
  isProduction: env.NODE_ENV === 'production',
  databaseUrl: env.DATABASE_URL,
  port: env.API_PORT,
  webOrigin: env.WEB_ORIGIN,
  storageEncryptionKey: env.STORAGE_ENCRYPTION_KEY,
  localStorageDir: path.resolve(repoRoot, env.LOCAL_STORAGE_DIR),
  autoShiftIntervalHours: env.AUTO_SHIFT_INTERVAL_HOURS,
  disableAutoShift: env.DISABLE_AUTO_SHIFT,
  drizzleDir: path.join(apiRoot, 'drizzle'),
} as const;
