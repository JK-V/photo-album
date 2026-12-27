import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../db/client.js';
import { assets } from '../db/schema.js';
import { listStorageLocations } from '../services/storage.service.js';

const GB = 1_000_000_000;

interface AssetStatsRow {
  total: number;
  images: number;
  videos: number;
  favorites: number;
  archived: number;
  trashed: number;
  bytes: string | number;
}

export async function statsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/stats', async () => {
    const locations = await listStorageLocations();
    const originalBytes = locations.reduce((sum, location) => sum + location.usedBytes, 0);
    const derivativeBytes = locations.reduce((sum, location) => sum + location.derivativeBytes, 0);
    const coldBytes = locations
      .filter((location) => location.tier === 'cold' || location.tier === 'archive')
      .reduce((sum, location) => sum + location.usedBytes, 0);
    const coldPercent = originalBytes > 0 ? Math.round((coldBytes / originalBytes) * 100) : 0;
    const costPerMonth = locations.reduce(
      (sum, location) =>
        sum + ((location.usedBytes + location.derivativeBytes) / GB) * location.costPerGbMonth,
      0,
    );
    const primary = locations.find((location) => location.isPrimary);

    const [assetStats] = (await db
      .select({
        total: sql<number>`(count(*) filter (where ${assets.deletedAt} is null))::int`,
        images: sql<number>`(count(*) filter (where ${assets.deletedAt} is null and ${assets.mediaType} = 'image'))::int`,
        videos: sql<number>`(count(*) filter (where ${assets.deletedAt} is null and ${assets.mediaType} = 'video'))::int`,
        favorites: sql<number>`(count(*) filter (where ${assets.deletedAt} is null and ${assets.isFavorite} = true))::int`,
        archived: sql<number>`(count(*) filter (where ${assets.deletedAt} is null and ${assets.archivedAt} is not null))::int`,
        trashed: sql<number>`(count(*) filter (where ${assets.deletedAt} is not null))::int`,
        bytes: sql<string>`coalesce(sum(${assets.sizeBytes}) filter (where ${assets.deletedAt} is null), 0)`,
      })
      .from(assets)) as unknown as AssetStatsRow[];

    return {
      assets: {
        total: Number(assetStats?.total ?? 0),
        images: Number(assetStats?.images ?? 0),
        videos: Number(assetStats?.videos ?? 0),
        favorites: Number(assetStats?.favorites ?? 0),
        archived: Number(assetStats?.archived ?? 0),
        trashed: Number(assetStats?.trashed ?? 0),
        bytes: Number(assetStats?.bytes ?? 0),
      },
      storage: {
        totalBytes: originalBytes + derivativeBytes,
        originalBytes,
        derivativeBytes,
        coldBytes,
        coldPercent,
        costPerMonth,
        potentialSavingsPerMonth: 0,
        locations: locations.length,
        primaryLocationName: primary?.name ?? null,
      },
      duplicates: {
        groups: 0,
        reclaimableBytes: 0,
      },
    };
  });
}
