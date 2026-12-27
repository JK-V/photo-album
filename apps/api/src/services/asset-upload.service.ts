import { createReadStream } from 'node:fs';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { assets, jobs, type AssetRow } from '../db/schema.js';
import { badRequest, HttpError } from '../lib/http-error.js';
import { wakeWorker } from '../jobs/worker.js';
import { buildOriginalStorageKey, getAssetDto } from './asset.service.js';
import type { MediaType, UploadAssetResult } from './asset.types.js';
import { createAdapterForRow, getPrimaryStorageLocation } from './storage.service.js';

export interface RegisterUploadInput {
  tempPath: string;
  sha256: string;
  sizeBytes: number;
  filename: string;
  extension: string;
  mimeType: string;
  mediaType: MediaType;
}

async function requeueFailedAsset(asset: AssetRow): Promise<AssetRow> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(assets)
      .set({
        status: 'processing',
        processingError: null,
        deletedAt: null,
        lastAccessedAt: now,
        updatedAt: now,
      })
      .where(eq(assets.id, asset.id))
      .returning();
    await tx.insert(jobs).values({
      type: 'process_asset',
      payload: { assetId: asset.id },
      status: 'queued',
      runAt: now,
    });
    return updated;
  });
}

async function handleExistingAsset(existing: AssetRow): Promise<UploadAssetResult> {
  const now = new Date();
  if (existing.status === 'failed') {
    const updated = await requeueFailedAsset(existing);
    wakeWorker();
    return {
      asset: await getAssetDto(updated.id),
      duplicate: true,
      restored: existing.deletedAt !== null,
    };
  }
  const [updated] = await db
    .update(assets)
    .set({
      deletedAt: null,
      lastAccessedAt: now,
      updatedAt: existing.deletedAt ? now : existing.updatedAt,
    })
    .where(eq(assets.id, existing.id))
    .returning();
  return {
    asset: await getAssetDto(updated.id),
    duplicate: true,
    restored: existing.deletedAt !== null,
  };
}

export async function registerUploadedAsset(input: RegisterUploadInput): Promise<UploadAssetResult> {
  if (input.sizeBytes <= 0) throw badRequest('Uploaded file is empty.', 'EMPTY_FILE');

  const [existing] = await db.select().from(assets).where(eq(assets.sha256, input.sha256)).limit(1);
  if (existing) return handleExistingAsset(existing);

  const primary = await getPrimaryStorageLocation();
  const adapter = createAdapterForRow(primary);
  const storageKey = buildOriginalStorageKey(input.sha256, input.extension);

  try {
    await adapter.put(storageKey, createReadStream(input.tempPath), {
      size: input.sizeBytes,
      contentType: input.mimeType,
    });
  } catch {
    throw new HttpError(502, 'Could not write the uploaded file to primary storage.', 'STORAGE_WRITE_FAILED');
  }

  const now = new Date();
  let inserted: AssetRow | null = null;
  try {
    inserted = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(assets)
        .values({
          sha256: input.sha256,
          filename: input.filename,
          mimeType: input.mimeType,
          mediaType: input.mediaType,
          sizeBytes: input.sizeBytes,
          status: 'processing',
          storageLocationId: primary.id,
          storageKey,
          lastAccessedAt: now,
        })
        .onConflictDoNothing({ target: assets.sha256 })
        .returning();
      if (!row) return null;
      await tx.insert(jobs).values({
        type: 'process_asset',
        payload: { assetId: row.id },
        status: 'queued',
        runAt: now,
      });
      return row;
    });
  } catch (error) {
    await adapter.delete(storageKey).catch(() => undefined);
    throw error;
  }

  if (!inserted) {
    const [winner] = await db.select().from(assets).where(eq(assets.sha256, input.sha256)).limit(1);
    if (!winner) {
      await adapter.delete(storageKey).catch(() => undefined);
      throw new HttpError(500, 'Could not resolve a concurrent upload. Please retry.', 'UPLOAD_RACE');
    }
    if (winner.storageLocationId !== primary.id || winner.storageKey !== storageKey) {
      await adapter.delete(storageKey).catch(() => undefined);
    }
    return handleExistingAsset(winner);
  }

  wakeWorker();
  return {
    asset: await getAssetDto(inserted.id),
    duplicate: false,
    restored: false,
  };
}
