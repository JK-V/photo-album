import type { LucideIcon } from 'lucide-react';
import { Archive, Flame, Snowflake, Sun } from 'lucide-react';
import type {
  LocalStorageConfig,
  S3StorageConfig,
  StorageLocation,
  StorageProvider,
  StorageTier,
} from './types';

export interface TierMeta {
  label: string;
  hint: string;
  icon: LucideIcon;
  badge: string;
  text: string;
  dot: string;
  bar: string;
  tile: string;
}

export const TIER_ORDER: StorageTier[] = ['hot', 'warm', 'cold', 'archive'];

export const TIER_META: Record<StorageTier, TierMeta> = {
  hot: {
    label: 'Hot',
    hint: 'New uploads and instant previews',
    icon: Flame,
    badge: 'border-orange-500/25 bg-orange-500/10 text-orange-600 dark:border-orange-400/25 dark:text-orange-300',
    text: 'text-orange-600 dark:text-orange-300',
    dot: 'bg-orange-400',
    bar: 'bg-gradient-to-r from-orange-400 to-amber-400',
    tile: 'border-orange-500/20 bg-orange-500/10 text-orange-600 dark:text-orange-300',
  },
  warm: {
    label: 'Warm',
    hint: 'Originals with everyday access',
    icon: Sun,
    badge: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:border-emerald-400/25 dark:text-emerald-300',
    text: 'text-emerald-600 dark:text-emerald-300',
    dot: 'bg-emerald-400',
    bar: 'bg-gradient-to-r from-emerald-400 to-teal-400',
    tile: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300',
  },
  cold: {
    label: 'Cold',
    hint: 'Cheap storage for older originals',
    icon: Snowflake,
    badge: 'border-sky-500/25 bg-sky-500/10 text-sky-600 dark:border-sky-400/25 dark:text-sky-300',
    text: 'text-sky-600 dark:text-sky-300',
    dot: 'bg-sky-400',
    bar: 'bg-gradient-to-r from-sky-400 to-blue-400',
    tile: 'border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-300',
  },
  archive: {
    label: 'Archive',
    hint: 'Deepest savings, slowest restore',
    icon: Archive,
    badge: 'border-violet-500/25 bg-violet-500/10 text-violet-600 dark:border-violet-400/25 dark:text-violet-300',
    text: 'text-violet-600 dark:text-violet-300',
    dot: 'bg-violet-400',
    bar: 'bg-gradient-to-r from-violet-400 to-fuchsia-400',
    tile: 'border-violet-500/20 bg-violet-500/10 text-violet-600 dark:text-violet-300',
  },
};

export const PROVIDER_LABEL: Record<StorageProvider, string> = {
  local: 'Local / NAS',
  s3: 'S3-compatible',
};

export const GIB = 1024 ** 3;
const GB = 1_000_000_000;

export function getLocalConfig(location: StorageLocation): LocalStorageConfig | null {
  if (location.provider !== 'local') return null;
  const config = location.config as Partial<LocalStorageConfig>;
  return typeof config?.path === 'string' ? { type: 'local', path: config.path } : null;
}

export function getS3Config(location: StorageLocation): S3StorageConfig | null {
  if (location.provider !== 's3') return null;
  const config = location.config as Partial<S3StorageConfig>;
  return {
    type: 's3',
    endpoint: config.endpoint,
    region: config.region ?? 'us-east-1',
    bucket: config.bucket ?? '',
    forcePathStyle: Boolean(config.forcePathStyle),
  };
}

export function locationTotalBytes(
  location: Pick<StorageLocation, 'usedBytes' | 'derivativeBytes'>,
): number {
  return (location.usedBytes ?? 0) + (location.derivativeBytes ?? 0);
}

export function estimateMonthlyCost(
  location: Pick<StorageLocation, 'usedBytes' | 'derivativeBytes' | 'costPerGbMonth'>,
): number {
  return (locationTotalBytes(location) / GB) * location.costPerGbMonth;
}

export function formatCostPerGb(cost: number): string {
  if (cost === 0) return 'Free';
  if (cost < 0.01) return `$${cost.toFixed(4)}`;
  if (cost < 0.1) return `$${Number(cost.toFixed(3))}`;
  return `$${cost.toFixed(2)}`;
}

export function capacityPercent(
  location: Pick<StorageLocation, 'usedBytes' | 'derivativeBytes' | 'capacityBytes'>,
): number | null {
  if (!location.capacityBytes || location.capacityBytes <= 0) return null;
  return Math.min(100, (locationTotalBytes(location) / location.capacityBytes) * 100);
}
