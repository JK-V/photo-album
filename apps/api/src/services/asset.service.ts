import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  assetDerivatives,
  assets,
  jobs,
  storageLocations,
  type AssetDerivativeRow,
  type AssetRow,
  type StorageLocationRow,
} from '../db/schema.js';
import { badRequest, conflict, notFound, HttpError } from '../lib/http-error.js';
import { createAdapterForRow } from './storage.service.js';
import type {
  AssetDerivativeDto,
  AssetDto,
  AssetListFilters,
  AssetListResult,
  AssetPatchInput,
  DerivativeKind,
} from './asset.types.js';

const ACCESS_TOUCH_INTERVAL_MS = 5 * 60 * 1000;

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function serializeDerivative(row: AssetDerivativeRow): AssetDerivativeDto {
  return {
    kind: row.kind,
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    sizeBytes: row.sizeBytes,
  };
}

export function serializeAsset(
  row: AssetRow,
  location: Pick<StorageLocationRow, 'id' | 'name' | 'tier'> | undefined,
  derivatives: AssetDerivativeRow[],
): AssetDto {
  return {
    id: row.id,
    sha256: row.sha256,
    filename: row.filename,
    mimeType: row.mimeType,
    mediaType: row.mediaType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    durationMs: row.durationMs,
    takenAt: toIso(row.takenAt),
    cameraMake: row.cameraMake,
    cameraModel: row.cameraModel,
    lensModel: row.lensModel,
    iso: row.iso,
    fNumber: row.fNumber,
    exposureTime: row.exposureTime,
    focalLength: row.focalLength,
    latitude: row.latitude,
    longitude: row.longitude,
    altitude: row.altitude,
    description: row.description,
    status: row.status,
    processingError: row.processingError,
    pHash: row.pHash,
    storageLocationId: row.storageLocationId,
    storageLocationName: location?.name ?? 'Unknown storage',
    storageTier: location?.tier ?? 'hot',
    isFavorite: row.isFavorite,
    favoriteAt: toIso(row.favoriteAt),
    archivedAt: toIso(row.archivedAt),
    deletedAt: toIso(row.deletedAt),
    lastAccessedAt: row.lastAccessedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    derivatives: derivatives
      .filter((derivative) => derivative.kind === 'thumbnail' || derivative.kind === 'preview')
      .sort((a, b) => (a.kind === 'thumbnail' ? -1 : b.kind === 'thumbnail' ? 1 : 0))
      .map(serializeDerivative),
  };
}

export async function getAssetRow(id: string): Promise<AssetRow> {
  const [row] = await db.select().from(assets).where(eq(assets.id, id)).limit(1);
  if (!row) throw notFound('Asset not found');
  return row;
}

export async function getAssetDto(id: string): Promise<AssetDto> {
  const row = await getAssetRow(id);
  const [location] = await db
    .select()
    .from(storageLocations)
    .where(eq(storageLocations.id, row.storageLocationId))
    .limit(1);
  const derivatives = await db
    .select()
    .from(assetDerivatives)
    .where(eq(assetDerivatives.assetId, row.id));
  return serializeAsset(row, location, derivatives);
}

export async function touchAssetAccess(id: string): Promise<void> {
  const threshold = new Date(Date.now() - ACCESS_TOUCH_INTERVAL_MS);
  try {
    await db
      .update(assets)
      .set({ lastAccessedAt: new Date() })
      .where(and(eq(assets.id, id), sql`${assets.lastAccessedAt} < ${threshold}`));
  } catch {
    // Access tracking must never block media delivery.
  }
}

export function buildOriginalStorageKey(sha256: string, extension: string): string {
  return `originals/${sha256.slice(0, 2)}/${sha256}.${extension}`;
}

export function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ offset }), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      parsed &&
      typeof parsed === 'object' &&
      'offset' in parsed &&
      typeof (parsed as { offset: unknown }).offset === 'number' &&
      Number.isInteger((parsed as { offset: number }).offset) &&
      (parsed as { offset: number }).offset >= 0
    ) {
      return (parsed as { offset: number }).offset;
    }
  } catch {
    // Fall through to the validation error below.
  }
  throw badRequest('Invalid pagination cursor.', 'INVALID_CURSOR');
}

const effectiveDate = sql`coalesce(${assets.takenAt}, ${assets.createdAt})`;

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export async function listAssets(filters: AssetListFilters): Promise<AssetListResult> {
  const offset = decodeCursor(filters.cursor);
  const conditions: SQL[] = [];

  if (filters.favorite !== undefined) conditions.push(eq(assets.isFavorite, filters.favorite));
  if (filters.archived === true) conditions.push(isNotNull(assets.archivedAt));
  if (filters.archived === false) conditions.push(isNull(assets.archivedAt));
  if (filters.deleted === true) conditions.push(isNotNull(assets.deletedAt));
  if (filters.deleted === false) conditions.push(isNull(assets.deletedAt));
  if (filters.mediaType) conditions.push(eq(assets.mediaType, filters.mediaType));
  if (filters.search) {
    const pattern = `%${escapeLikePattern(filters.search)}%`;
    const searchCondition = or(
      ilike(assets.filename, pattern),
      sql`coalesce(${assets.description}, '') ILIKE ${pattern} ESCAPE '\\'`,
    );
    if (searchCondition) conditions.push(searchCondition);
  }
  if (filters.from) conditions.push(sql`${effectiveDate} >= ${filters.from}`);
  if (filters.to) conditions.push(sql`${effectiveDate} <= ${filters.to}`);

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  let orderBy;
  switch (filters.sort) {
    case 'oldest':
      orderBy = [asc(effectiveDate), asc(assets.createdAt), asc(assets.id)];
      break;
    case 'largest':
      orderBy = [desc(assets.sizeBytes), desc(assets.createdAt), desc(assets.id)];
      break;
    case 'smallest':
      orderBy = [asc(assets.sizeBytes), asc(assets.createdAt), asc(assets.id)];
      break;
    case 'name':
      orderBy = [asc(sql`lower(${assets.filename})`), asc(assets.id)];
      break;
    case 'name_desc':
      orderBy = [desc(sql`lower(${assets.filename})`), desc(assets.id)];
      break;
    case 'newest':
    default:
      orderBy = [desc(effectiveDate), desc(assets.createdAt), desc(assets.id)];
      break;
  }

  const rows = await db
    .select()
    .from(assets)
    .where(whereClause)
    .orderBy(...orderBy)
    .limit(filters.limit + 1)
    .offset(offset);

  const hasMore = rows.length > filters.limit;
  const pageRows = hasMore ? rows.slice(0, filters.limit) : rows;
  const assetIds = pageRows.map((row) => row.id);

  const locations = await db.select().from(storageLocations);
  const locationMap = new Map(locations.map((location) => [location.id, location]));

  const derivativeRows =
    assetIds.length > 0
      ? await db.select().from(assetDerivatives).where(inArray(assetDerivatives.assetId, assetIds))
      : [];
  const derivativesByAsset = new Map<string, AssetDerivativeRow[]>();
  for (const derivative of derivativeRows) {
    const list = derivativesByAsset.get(derivative.assetId) ?? [];
    list.push(derivative);
    derivativesByAsset.set(derivative.assetId, list);
  }

  return {
    assets: pageRows.map((row) =>
      serializeAsset(row, locationMap.get(row.storageLocationId), derivativesByAsset.get(row.id) ?? []),
    ),
    nextCursor: hasMore ? encodeCursor(offset + filters.limit) : null,
  };
}

function normalizeDescription(value: string | null | undefined): string | null {
  if (value === undefined) return null;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function patchAsset(id: string, input: AssetPatchInput): Promise<AssetDto> {
  await getAssetRow(id);
  const now = new Date();
  const updates: Partial<typeof assets.$inferInsert> = { updatedAt: now };

  if (input.isFavorite !== undefined) {
    updates.isFavorite = input.isFavorite;
    updates.favoriteAt = input.isFavorite ? now : null;
  }
  if (input.archived !== undefined) {
    updates.archivedAt = input.archived ? now : null;
  }
  if (input.description !== undefined) {
    updates.description = normalizeDescription(input.description);
  }

  await db.update(assets).set(updates).where(eq(assets.id, id));
  return getAssetDto(id);
}

export async function trashAsset(id: string): Promise<AssetDto> {
  const row = await getAssetRow(id);
  if (!row.deletedAt) {
    await db
      .update(assets)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(assets.id, id));
  }
  return getAssetDto(id);
}

export async function restoreAsset(id: string): Promise<AssetDto> {
  const row = await getAssetRow(id);
  if (row.deletedAt) {
    await db
      .update(assets)
      .set({ deletedAt: null, updatedAt: new Date() })
      .where(eq(assets.id, id));
  }
  return getAssetDto(id);
}

export async function permanentlyDeleteAsset(id: string): Promise<void> {
  const asset = await getAssetRow(id);
  if (!asset.deletedAt) {
    throw conflict('Only assets in Trash can be permanently deleted.', 'NOT_IN_TRASH');
  }
  if (asset.status === 'processing') {
    throw conflict('This asset is still being processed. Try again shortly.', 'ASSET_PROCESSING');
  }

  const derivatives = await db.select().from(assetDerivatives).where(eq(assetDerivatives.assetId, id));
  const locationIds = Array.from(new Set([asset.storageLocationId, ...derivatives.map((d) => d.storageLocationId)]));
  const locationRows = await db
    .select()
    .from(storageLocations)
    .where(inArray(storageLocations.id, locationIds));
  const locationMap = new Map(locationRows.map((row) => [row.id, row]));

  const adapters = new Map<string, ReturnType<typeof createAdapterForRow>>();
  const getAdapter = (locationId: string) => {
    const location = locationMap.get(locationId);
    if (!location) throw new Error('Storage location for this asset no longer exists.');
    let adapter = adapters.get(locationId);
    if (!adapter) {
      adapter = createAdapterForRow(location);
      adapters.set(locationId, adapter);
    }
    return adapter;
  };

  try {
    for (const derivative of derivatives) {
      await getAdapter(derivative.storageLocationId).delete(derivative.storageKey);
    }
    await getAdapter(asset.storageLocationId).delete(asset.storageKey);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown storage error';
    throw new HttpError(502, `Could not delete stored files: ${message}`, 'STORAGE_DELETE_FAILED');
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(jobs)
      .where(
        and(
          eq(jobs.type, 'process_asset'),
          sql`${jobs.payload} ->> 'assetId' = ${asset.id}`,
          inArray(jobs.status, ['queued', 'failed']),
        ),
      );
    await tx.delete(assets).where(eq(assets.id, asset.id));
  });
}

export async function emptyTrash(): Promise<{ deleted: number; failed: Array<{ id: string; message: string }> }> {
  const rows = await db.select({ id: assets.id }).from(assets).where(isNotNull(assets.deletedAt));
  let deleted = 0;
  const failed: Array<{ id: string; message: string }> = [];
  for (const row of rows) {
    try {
      await permanentlyDeleteAsset(row.id);
      deleted += 1;
    } catch (error) {
      failed.push({ id: row.id, message: error instanceof Error ? error.message : 'Delete failed' });
    }
  }
  return { deleted, failed };
}

export type { DerivativeKind };
