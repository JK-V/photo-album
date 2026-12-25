import type { FastifyInstance } from 'fastify';
import { listStorageLocations } from '../services/storage.service.js';

const GB = 1_000_000_000;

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

    return {
      assets: {
        total: 0,
        images: 0,
        videos: 0,
        favorites: 0,
        archived: 0,
        trashed: 0,
        bytes: originalBytes,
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
