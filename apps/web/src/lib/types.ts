export type StorageProvider = 'local' | 's3';
export type StorageTier = 'hot' | 'warm' | 'cold' | 'archive';
export type MediaType = 'image' | 'video' | 'other';
export type AssetStatus = 'processing' | 'ready' | 'failed';

export interface LocalStorageConfig {
  type?: 'local';
  path: string;
}

export interface S3StorageConfig {
  type?: 's3';
  endpoint?: string;
  region: string;
  bucket: string;
  forcePathStyle: boolean;
}

export type StorageConfig = LocalStorageConfig | S3StorageConfig;

export interface S3Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

export interface StorageLocation {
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

export interface StorageLocationWriteInput {
  name: string;
  provider: StorageProvider;
  tier: StorageTier;
  costPerGbMonth: number;
  capacityBytes: number | null;
  config: LocalStorageConfig | S3StorageConfig;
  credentials?: S3Credentials | null;
}

export interface StorageTestInput {
  locationId?: string;
  provider: StorageProvider;
  config: LocalStorageConfig | S3StorageConfig;
  credentials?: S3Credentials | null;
}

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
