import type { Readable } from 'node:stream';

export type StorageProvider = 'local' | 's3';
export type StorageTier = 'hot' | 'warm' | 'cold' | 'archive';

export interface LocalStorageConfig {
  type: 'local';
  path: string;
}

export interface S3StorageConfig {
  type: 's3';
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

export const TIER_RANK: Record<StorageTier, number> = {
  hot: 0,
  warm: 1,
  cold: 2,
  archive: 3,
};

export const TIER_LABELS: Record<StorageTier, string> = {
  hot: 'Hot',
  warm: 'Warm',
  cold: 'Cold',
  archive: 'Archive',
};

export const TIER_DESCRIPTIONS: Record<StorageTier, string> = {
  hot: 'Instant access, highest cost — best for primary storage and previews.',
  warm: 'Infrequently accessed originals, still fast to retrieve.',
  cold: 'Older originals, low monthly cost, occasional retrieval.',
  archive: 'Long-term keepers, cheapest storage with slowest retrieval.',
};

export interface ByteRange {
  start: number;
  end: number;
}

export interface ObjectMeta {
  exists: boolean;
  size?: number;
}

export interface GetObjectOptions {
  range?: ByteRange;
}

export interface PutObjectOptions {
  size?: number;
  contentType?: string;
}

export interface GetObjectResult {
  stream: Readable;
  contentLength: number;
  contentRange?: string;
  contentType?: string;
}

export class ObjectNotFoundError extends Error {
  constructor(key: string) {
    super(`Object not found: ${key}`);
    this.name = 'ObjectNotFoundError';
  }
}

export class RangeNotSatisfiableError extends Error {
  totalSize: number;

  constructor(totalSize: number) {
    super('Requested range is not satisfiable');
    this.name = 'RangeNotSatisfiableError';
    this.totalSize = totalSize;
  }
}

export interface StorageAdapter {
  put(key: string, body: Readable, options?: PutObjectOptions): Promise<void>;
  get(key: string, options?: GetObjectOptions): Promise<GetObjectResult>;
  delete(key: string): Promise<void>;
  head(key: string): Promise<ObjectMeta>;
  test(): Promise<void>;
}

export function isS3Config(config: StorageConfig): config is S3StorageConfig {
  return config.type === 's3';
}

export function isLocalConfig(config: StorageConfig): config is LocalStorageConfig {
  return config.type === 'local';
}
