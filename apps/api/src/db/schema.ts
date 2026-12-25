import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { StorageConfig } from '../storage/types.js';

export const storageProviderEnum = pgEnum('storage_provider', ['local', 's3']);
export const storageTierEnum = pgEnum('storage_tier', ['hot', 'warm', 'cold', 'archive']);

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull().$type<unknown>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const storageLocations = pgTable(
  'storage_locations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    provider: storageProviderEnum('provider').notNull(),
    tier: storageTierEnum('tier').notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    config: jsonb('config').$type<StorageConfig>().notNull(),
    credentialsEnc: text('credentials_enc'),
    costPerGbMonth: numeric('cost_per_gb_month', { precision: 10, scale: 4 }).notNull().default('0'),
    capacityBytes: bigint('capacity_bytes', { mode: 'number' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('storage_locations_single_primary_idx')
      .on(table.isPrimary)
      .where(sql`is_primary = true`),
  ],
);

export type StorageLocationRow = typeof storageLocations.$inferSelect;
export type NewStorageLocation = typeof storageLocations.$inferInsert;
