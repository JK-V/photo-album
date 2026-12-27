import fs from 'node:fs/promises';
import path from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import { config, repoRoot } from '../config.js';
import { db } from '../db/client.js';
import { assetDerivatives, assets, storageLocations, type StorageLocationRow } from '../db/schema.js';
import { decryptJson, encryptJson } from '../lib/crypto.js';
import { badRequest, conflict, notFound } from '../lib/http-error.js';
import { LocalStorageAdapter } from '../storage/local.adapter.js';
import { S3StorageAdapter } from '../storage/s3.adapter.js';
import {
  isLocalConfig,
  isS3Config,
  TIER_RANK,
  type S3Credentials,
  type S3StorageConfig,
  type StorageAdapter,
  type StorageConfig,
  type StorageProvider,
  type StorageTier,
} from '../storage/types.js';

export interface LocalConfigInput {
  path: string;
}

export interface S3ConfigInput {
  endpoint?: string;
  region: string;
  bucket: string;
  forcePathStyle: boolean;
}

export interface LocationWriteInput {
  name: string;
  provider: StorageProvider;
  tier: StorageTier;
  costPerGbMonth: number;
  capacityBytes?: number | null;
  config: LocalConfigInput | S3ConfigInput;
  credentials?: S3Credentials | null;
}

export interface StorageLocationDto {
  id: string;
  name: string;
  provider: StorageProvider;
  tier: StorageTier;
  isPrimary: boolean;
  config: StorageConfig;
  costPerGbMonth: number;
  capacityBytes: number | null;
  hasCredentials: boolean;
  usedBytes: number;
  assetCount: number;
  derivativeBytes: number;
  derivativeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StorageUsage {
  usedBytes: number;
  assetCount: number;
  derivativeBytes: number;
  derivativeCount: number;
}

export function getLocationCredentials(row: Pick<StorageLocationRow, 'credentialsEnc'>): S3Credentials | null {
  if (!row.credentialsEnc) return null;
  try {
    return decryptJson<S3Credentials>(row.credentialsEnc, config.storageEncryptionKey);
  } catch {
    throw new Error('Stored credentials could not be decrypted. Check STORAGE_ENCRYPTION_KEY.');
  }
}

export function createAdapter(configValue: StorageConfig, credentials?: S3Credentials | null): StorageAdapter {
  if (isLocalConfig(configValue)) {
    return new LocalStorageAdapter(configValue.path);
  }
  if (isS3Config(configValue)) {
    return new S3StorageAdapter(configValue, credentials ?? null);
  }
  throw new Error('Unsupported storage configuration');
}

export function createAdapterForRow(row: StorageLocationRow): StorageAdapter {
  return createAdapter(row.config, row.provider === 's3' ? getLocationCredentials(row) : null);
}

export function serializeStorageLocation(row: StorageLocationRow, usage?: StorageUsage): StorageLocationDto {
  const { credentialsEnc, costPerGbMonth, ...rest } = row;
  return {
    ...rest,
    costPerGbMonth: Number(costPerGbMonth),
    hasCredentials: Boolean(credentialsEnc),
    usedBytes: usage?.usedBytes ?? 0,
    assetCount: usage?.assetCount ?? 0,
    derivativeBytes: usage?.derivativeBytes ?? 0,
    derivativeCount: usage?.derivativeCount ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function normalizeConfig(input: LocationWriteInput): StorageConfig {
  if (input.provider === 'local') {
    const local = input.config as LocalConfigInput;
    const target = path.resolve(repoRoot, local.path.trim());
    return { type: 'local', path: target };
  }
  const s3 = input.config as S3ConfigInput;
  const normalized: S3StorageConfig = {
    type: 's3',
    region: s3.region.trim() || 'us-east-1',
    bucket: s3.bucket.trim(),
    forcePathStyle: Boolean(s3.forcePathStyle),
  };
  if (s3.endpoint?.trim()) normalized.endpoint = s3.endpoint.trim();
  return normalized;
}

function assertConfigMatchesProvider(provider: StorageProvider, cfg: StorageConfig): void {
  if (provider === 'local' && !isLocalConfig(cfg)) throw badRequest('Local storage requires a filesystem path.');
  if (provider === 's3' && !isS3Config(cfg)) throw badRequest('S3 storage requires bucket and region configuration.');
}

export async function listStorageLocationRows(): Promise<StorageLocationRow[]> {
  const rows = await db.select().from(storageLocations);
  return rows.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    const tierDiff = TIER_RANK[a.tier] - TIER_RANK[b.tier];
    if (tierDiff !== 0) return tierDiff;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

export async function getStorageLocationRow(id: string): Promise<StorageLocationRow> {
  const [row] = await db.select().from(storageLocations).where(eq(storageLocations.id, id)).limit(1);
  if (!row) throw notFound('Storage location not found');
  return row;
}

export async function getPrimaryStorageLocation(): Promise<StorageLocationRow> {
  const [row] = await db
    .select()
    .from(storageLocations)
    .where(eq(storageLocations.isPrimary, true))
    .limit(1);
  if (!row) throw new Error('No primary storage location is configured');
  return row;
}

export async function getStorageUsageMap(): Promise<Map<string, StorageUsage>> {
  const usage = new Map<string, StorageUsage>();
  const getEntry = (locationId: string): StorageUsage => {
    let entry = usage.get(locationId);
    if (!entry) {
      entry = { usedBytes: 0, assetCount: 0, derivativeBytes: 0, derivativeCount: 0 };
      usage.set(locationId, entry);
    }
    return entry;
  };

  const assetRows = await db
    .select({
      locationId: assets.storageLocationId,
      usedBytes: sql<string>`coalesce(sum(${assets.sizeBytes}), 0)`,
      assetCount: sql<number>`count(*)::int`,
    })
    .from(assets)
    .groupBy(assets.storageLocationId);
  for (const row of assetRows) {
    const entry = getEntry(row.locationId);
    entry.usedBytes = Number(row.usedBytes);
    entry.assetCount = Number(row.assetCount);
  }

  const derivativeRows = await db
    .select({
      locationId: assetDerivatives.storageLocationId,
      derivativeBytes: sql<string>`coalesce(sum(${assetDerivatives.sizeBytes}), 0)`,
      derivativeCount: sql<number>`count(*)::int`,
    })
    .from(assetDerivatives)
    .groupBy(assetDerivatives.storageLocationId);
  for (const row of derivativeRows) {
    const entry = getEntry(row.locationId);
    entry.derivativeBytes = Number(row.derivativeBytes);
    entry.derivativeCount = Number(row.derivativeCount);
  }

  return usage;
}

export async function getStorageLocationDto(id: string): Promise<StorageLocationDto> {
  const row = await getStorageLocationRow(id);
  const usage = await getStorageUsageMap();
  return serializeStorageLocation(row, usage.get(id));
}

export async function listStorageLocations(): Promise<StorageLocationDto[]> {
  const rows = await listStorageLocationRows();
  const usage = await getStorageUsageMap();
  return rows.map((row) => serializeStorageLocation(row, usage.get(row.id)));
}

export async function testConnection(input: {
  locationId?: string;
  provider: StorageProvider;
  config: LocalConfigInput | S3ConfigInput;
  credentials?: S3Credentials | null;
}): Promise<{ ok: true; message: string }> {
  const normalized = normalizeConfig({
    name: 'connection-test',
    provider: input.provider,
    tier: 'hot',
    costPerGbMonth: 0,
    config: input.config,
  });
  assertConfigMatchesProvider(input.provider, normalized);

  let credentials: S3Credentials | null = input.credentials ?? null;
  if (input.provider === 's3' && input.locationId) {
    const existing = await getStorageLocationRow(input.locationId);
    if (existing.provider !== 's3') throw badRequest('Storage location provider mismatch.');
    if (input.credentials === undefined) {
      credentials = getLocationCredentials(existing);
    }
  }

  const adapter = createAdapter(normalized, credentials);
  try {
    await adapter.test();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Connection test failed';
    throw badRequest(message, 'STORAGE_TEST_FAILED');
  }
  return { ok: true, message: 'Connection successful' };
}

export async function createStorageLocation(input: LocationWriteInput): Promise<StorageLocationDto> {
  const name = input.name.trim();
  if (!name) throw badRequest('Storage name is required.');

  const existing = await db
    .select({ id: storageLocations.id })
    .from(storageLocations)
    .where(sql`lower(${storageLocations.name}) = lower(${name})`)
    .limit(1);
  if (existing.length > 0) throw conflict('A storage location with that name already exists.');

  const normalized = normalizeConfig(input);
  assertConfigMatchesProvider(input.provider, normalized);
  const credentials = input.provider === 's3' ? input.credentials ?? null : null;

  const adapter = createAdapter(normalized, credentials);
  try {
    await adapter.test();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not connect to storage';
    throw badRequest(`Storage connection failed: ${message}`, 'STORAGE_CONNECTION_FAILED');
  }

  const hasAny = await db.select({ id: storageLocations.id }).from(storageLocations).limit(1);
  const [row] = await db
    .insert(storageLocations)
    .values({
      name,
      provider: input.provider,
      tier: input.tier,
      isPrimary: hasAny.length === 0,
      config: normalized,
      credentialsEnc: credentials ? encryptJson(credentials, config.storageEncryptionKey) : null,
      costPerGbMonth: input.costPerGbMonth.toFixed(4),
      capacityBytes: input.capacityBytes ?? null,
    })
    .returning();
  return serializeStorageLocation(row);
}

export async function updateStorageLocation(id: string, input: LocationWriteInput): Promise<StorageLocationDto> {
  const existing = await getStorageLocationRow(id);
  if (existing.provider !== input.provider) {
    throw badRequest('The storage provider cannot be changed after creation.');
  }

  const name = input.name.trim();
  if (!name) throw badRequest('Storage name is required.');
  const duplicate = await db
    .select({ id: storageLocations.id })
    .from(storageLocations)
    .where(and(sql`lower(${storageLocations.name}) = lower(${name})`, sql`${storageLocations.id} <> ${id}`))
    .limit(1);
  if (duplicate.length > 0) throw conflict('A storage location with that name already exists.');

  const normalized = normalizeConfig(input);
  assertConfigMatchesProvider(input.provider, normalized);

  let credentialsEnc: string | null | undefined;
  let credentialsForTest: S3Credentials | null = null;
  if (input.provider === 's3') {
    if (input.credentials === undefined) {
      credentialsEnc = undefined;
      credentialsForTest = getLocationCredentials(existing);
    } else if (input.credentials === null) {
      credentialsEnc = null;
    } else {
      credentialsEnc = encryptJson(input.credentials, config.storageEncryptionKey);
      credentialsForTest = input.credentials;
    }
  }

  const connectionChanged =
    JSON.stringify(existing.config) !== JSON.stringify(normalized) || credentialsEnc !== undefined;

  if (connectionChanged) {
    try {
      await createAdapter(normalized, credentialsForTest).test();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not connect to storage';
      throw badRequest(`Storage connection failed: ${message}`, 'STORAGE_CONNECTION_FAILED');
    }
  }

  const [row] = await db
    .update(storageLocations)
    .set({
      name,
      tier: input.tier,
      config: normalized,
      ...(credentialsEnc !== undefined ? { credentialsEnc } : {}),
      costPerGbMonth: input.costPerGbMonth.toFixed(4),
      capacityBytes: input.capacityBytes ?? null,
      updatedAt: new Date(),
    })
    .where(eq(storageLocations.id, id))
    .returning();
  const usage = await getStorageUsageMap();
  return serializeStorageLocation(row, usage.get(id));
}

export async function deleteStorageLocation(id: string): Promise<void> {
  const row = await getStorageLocationRow(id);
  if (row.isPrimary) throw conflict('The primary storage location cannot be deleted. Set another location as primary first.');
  const rows = await db.select({ id: storageLocations.id }).from(storageLocations);
  if (rows.length <= 1) throw conflict('At least one storage location is required.');
  const [assetRef] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(assets)
    .where(eq(assets.storageLocationId, id));
  const [derivativeRef] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(assetDerivatives)
    .where(eq(assetDerivatives.storageLocationId, id));
  if ((assetRef?.count ?? 0) > 0 || (derivativeRef?.count ?? 0) > 0) {
    throw conflict(
      'This storage location still holds assets or previews. Move or delete them before removing it.',
      'STORAGE_LOCATION_IN_USE',
    );
  }
  await db.delete(storageLocations).where(eq(storageLocations.id, id));
}

export async function setPrimaryStorageLocation(id: string): Promise<StorageLocationDto[]> {
  const target = await getStorageLocationRow(id);
  await db.transaction(async (tx) => {
    await tx.update(storageLocations).set({ isPrimary: false, updatedAt: new Date() }).where(eq(storageLocations.isPrimary, true));
    await tx.update(storageLocations).set({ isPrimary: true, updatedAt: new Date() }).where(eq(storageLocations.id, target.id));
  });
  return listStorageLocations();
}

export async function ensureDefaultStorage(): Promise<void> {
  const rows = await listStorageLocationRows();
  if (rows.length === 0) {
    await fs.mkdir(config.localStorageDir, { recursive: true });
    await db.insert(storageLocations).values({
      name: 'Local Vault',
      provider: 'local',
      tier: 'hot',
      isPrimary: true,
      config: { type: 'local', path: config.localStorageDir },
      costPerGbMonth: '0.0000',
    });
    return;
  }
  if (!rows.some((row) => row.isPrimary)) {
    await setPrimaryStorageLocation(rows[0].id);
  }
}

export async function testSavedStorageLocation(id: string): Promise<{ ok: true; message: string }> {
  const row = await getStorageLocationRow(id);
  try {
    await createAdapterForRow(row).test();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Connection test failed';
    throw badRequest(message, 'STORAGE_TEST_FAILED');
  }
  return { ok: true, message: 'Connection successful' };
}
