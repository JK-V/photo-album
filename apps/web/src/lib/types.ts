export type StorageProvider = 'local' | 's3';
export type StorageTier = 'hot' | 'warm' | 'cold' | 'archive';
export type MediaType = 'image' | 'video' | 'other';
export type AssetStatus = 'processing' | 'ready' | 'failed';

export interface LibraryStats {
  assets: {
    total: number;
    images: number;
    videos: number;
    favorites: number;
    archived: number;
    trashed: number;
    bytes: number;
  };
  storage: {
    totalBytes: number;
    originalBytes: number;
    derivativeBytes: number;
    coldBytes: number;
    coldPercent: number;
    costPerMonth: number;
    potentialSavingsPerMonth: number;
    locations: number;
    primaryLocationName: string | null;
  };
  duplicates: {
    groups: number;
    reclaimableBytes: number;
  };
}
