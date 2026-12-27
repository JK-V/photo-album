export type MediaType = 'image' | 'video';
export type AssetStatus = 'processing' | 'ready' | 'failed';
export type DerivativeKind = 'thumbnail' | 'preview';

export interface AssetDerivativeDto {
  kind: DerivativeKind;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface AssetDto {
  id: string;
  sha256: string;
  filename: string;
  mimeType: string;
  mediaType: MediaType;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  takenAt: string | null;
  cameraMake: string | null;
  cameraModel: string | null;
  lensModel: string | null;
  iso: number | null;
  fNumber: number | null;
  exposureTime: number | null;
  focalLength: number | null;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  description: string | null;
  status: AssetStatus;
  processingError: string | null;
  pHash: string | null;
  storageLocationId: string;
  storageLocationName: string;
  storageTier: string;
  isFavorite: boolean;
  favoriteAt: string | null;
  archivedAt: string | null;
  deletedAt: string | null;
  lastAccessedAt: string;
  createdAt: string;
  updatedAt: string;
  derivatives: AssetDerivativeDto[];
}

export type AssetSort = 'newest' | 'oldest' | 'largest' | 'smallest' | 'name' | 'name_desc';

export interface AssetListFilters {
  favorite?: boolean;
  archived?: boolean;
  deleted?: boolean;
  mediaType?: MediaType;
  search?: string;
  from?: Date;
  to?: Date;
  sort: AssetSort;
  limit: number;
  cursor?: string;
}

export interface AssetListResult {
  assets: AssetDto[];
  nextCursor: string | null;
}

export interface UploadAssetResult {
  asset: AssetDto;
  duplicate: boolean;
  restored: boolean;
}

export interface AssetPatchInput {
  isFavorite?: boolean;
  archived?: boolean;
  description?: string | null;
}
