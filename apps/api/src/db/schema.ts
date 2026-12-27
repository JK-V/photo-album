import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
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
export const mediaTypeEnum = pgEnum('media_type', ['image', 'video']);
export const assetStatusEnum = pgEnum('asset_status', ['processing', 'ready', 'failed']);
export const derivativeKindEnum = pgEnum('derivative_kind', ['thumbnail', 'preview']);
export const jobStatusEnum = pgEnum('job_status', ['queued', 'running', 'succeeded', 'failed']);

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

export const assets = pgTable(
  'assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sha256: text('sha256').notNull(),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    mediaType: mediaTypeEnum('media_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    width: integer('width'),
    height: integer('height'),
    durationMs: integer('duration_ms'),
    takenAt: timestamp('taken_at', { withTimezone: true }),
    cameraMake: text('camera_make'),
    cameraModel: text('camera_model'),
    lensModel: text('lens_model'),
    iso: integer('iso'),
    fNumber: doublePrecision('f_number'),
    exposureTime: doublePrecision('exposure_time'),
    focalLength: doublePrecision('focal_length'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    altitude: doublePrecision('altitude'),
    description: text('description'),
    status: assetStatusEnum('status').notNull().default('processing'),
    processingError: text('processing_error'),
    pHash: text('p_hash'),
    storageLocationId: uuid('storage_location_id')
      .notNull()
      .references(() => storageLocations.id),
    storageKey: text('storage_key').notNull(),
    isFavorite: boolean('is_favorite').notNull().default(false),
    favoriteAt: timestamp('favorite_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('assets_sha256_unique_idx').on(table.sha256),
    index('assets_status_idx').on(table.status),
    index('assets_media_type_idx').on(table.mediaType),
    index('assets_taken_at_idx').on(table.takenAt),
    index('assets_created_at_idx').on(table.createdAt),
    index('assets_deleted_at_idx').on(table.deletedAt),
    index('assets_archived_at_idx').on(table.archivedAt),
    index('assets_favorite_idx').on(table.isFavorite),
    index('assets_storage_location_idx').on(table.storageLocationId),
    index('assets_phash_idx').on(table.pHash),
  ],
);

export type AssetRow = typeof assets.$inferSelect;
export type NewAsset = typeof assets.$inferInsert;

export const assetDerivatives = pgTable(
  'asset_derivatives',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    kind: derivativeKindEnum('kind').notNull(),
    storageLocationId: uuid('storage_location_id')
      .notNull()
      .references(() => storageLocations.id),
    storageKey: text('storage_key').notNull(),
    mimeType: text('mime_type').notNull().default('image/webp'),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('asset_derivatives_asset_kind_unique_idx').on(table.assetId, table.kind),
    index('asset_derivatives_location_idx').on(table.storageLocationId),
  ],
);

export type AssetDerivativeRow = typeof assetDerivatives.$inferSelect;
export type NewAssetDerivative = typeof assetDerivatives.$inferInsert;

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull().$type<Record<string, unknown>>(),
    status: jobStatusEnum('status').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lockedBy: text('locked_by'),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    index('jobs_claim_idx').on(table.status, table.runAt, table.createdAt),
    index('jobs_type_idx').on(table.type),
  ],
);

export type JobRow = typeof jobs.$inferSelect;
export type NewJob = typeof jobs.$inferInsert;
