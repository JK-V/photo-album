import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { eq } from 'drizzle-orm';
import exifr from 'exifr';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import sharp from 'sharp';
import { db } from '../db/client.js';
import {
  assetDerivatives,
  assets,
  storageLocations,
  type AssetRow,
} from '../db/schema.js';
import { computePerceptualHash } from '../lib/phash.js';
import type { DerivativeKind } from './asset.types.js';
import { createAdapterForRow, getPrimaryStorageLocation } from './storage.service.js';

const ffmpegPath = ffmpegStatic as unknown as string | null;

const THUMBNAIL_WIDTH = 640;
const PREVIEW_WIDTH = 1600;
const PROCESS_TIMEOUT_MS = 5 * 60 * 1000;

interface DerivativeOutput {
  kind: DerivativeKind;
  buffer: Buffer;
  width: number;
  height: number;
}

interface ProcessedAsset {
  width: number;
  height: number;
  durationMs: number | null;
  takenAt: Date | null;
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
  pHash: string;
  derivatives: DerivativeOutput[];
}

function clampInt(value: number, min = 1, max = 2_147_483_647): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function safeExtension(filename: string): string {
  const ext = path.extname(filename).replace(/^\./, '').toLowerCase();
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : 'bin';
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (Array.isArray(value) && value.length > 0) return toFiniteNumber(value[0]);
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toText(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.replace(/\0/g, '').trim();
    return trimmed.length > 0 ? trimmed.slice(0, 255) : null;
  }
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  if (Array.isArray(value) && value.length > 0) return toText(value[0]);
  return null;
}

function firstValue(record: Record<string, unknown> | null, keys: string[]): unknown {
  if (!record) return undefined;
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key];
  }
  return undefined;
}

function validDate(date: Date | null): Date | null {
  if (!date || Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  if (year < 1900 || year > new Date().getFullYear() + 1) return null;
  return date;
}

function parseDateValue(value: unknown): Date | null {
  if (value instanceof Date) return validDate(value);
  if (Array.isArray(value) && value.length > 0) return parseDateValue(value[0]);
  if (typeof value === 'number' && Number.isFinite(value)) {
    const millis = value < 10_000_000_000 ? value * 1000 : value;
    return validDate(new Date(millis));
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const exifMatch = /^(\d{4})[:-](\d{2})[:-](\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(trimmed);
  if (exifMatch) {
    const [, year, month, day, hour, minute, second] = exifMatch;
    const parsed = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second ?? '0'),
    );
    if (!Number.isNaN(parsed.getTime())) return validDate(parsed);
  }
  return validDate(new Date(trimmed));
}

async function makeWebpDerivatives(inputPath: string): Promise<DerivativeOutput[]> {
  const thumbnail = await sharp(inputPath, { failOn: 'error' })
    .rotate()
    .resize({ width: THUMBNAIL_WIDTH, height: THUMBNAIL_WIDTH, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer({ resolveWithObject: true });
  const preview = await sharp(inputPath, { failOn: 'error' })
    .rotate()
    .resize({ width: PREVIEW_WIDTH, height: PREVIEW_WIDTH, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return [
    {
      kind: 'thumbnail',
      buffer: thumbnail.data,
      width: thumbnail.info.width,
      height: thumbnail.info.height,
    },
    {
      kind: 'preview',
      buffer: preview.data,
      width: preview.info.width,
      height: preview.info.height,
    },
  ];
}

async function readExif(filePath: string): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await exifr.parse(filePath, { tiff: true, exif: true, gps: true });
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  } catch {
    // Images without EXIF metadata are normal.
  }
  return null;
}

async function processImage(inputPath: string): Promise<ProcessedAsset> {
  const image = sharp(inputPath, { failOn: 'error' });
  const metadata = await image.metadata();
  if (
    !metadata.format ||
    !['jpeg', 'png', 'webp', 'gif', 'heif', 'tiff'].includes(metadata.format) ||
    !metadata.width ||
    !metadata.height
  ) {
    throw new Error('Unsupported or corrupt image file.');
  }

  const orientation = metadata.orientation ?? 1;
  const swapDimensions = orientation >= 5 && orientation <= 8;
  const width = clampInt(swapDimensions ? metadata.height : metadata.width);
  const height = clampInt(swapDimensions ? metadata.width : metadata.height);

  const exif = await readExif(inputPath);
  const takenAt = parseDateValue(
    firstValue(exif, ['DateTimeOriginal', 'CreateDate', 'DateTimeDigitized', 'ModifyDate']),
  );
  const isoValue = toFiniteNumber(firstValue(exif, ['ISO', 'ISOSpeedRatings']));
  const latitudeValue = toFiniteNumber(firstValue(exif, ['latitude', 'GPSLatitude']));
  const longitudeValue = toFiniteNumber(firstValue(exif, ['longitude', 'GPSLongitude']));

  const derivatives = await makeWebpDerivatives(inputPath);
  const pHash = await computePerceptualHash(inputPath);

  return {
    width,
    height,
    durationMs: null,
    takenAt,
    cameraMake: toText(firstValue(exif, ['Make'])),
    cameraModel: toText(firstValue(exif, ['Model'])),
    lensModel: toText(firstValue(exif, ['LensModel', 'Lens'])),
    iso: isoValue !== null ? clampInt(isoValue, 0, 10_000_000) : null,
    fNumber: toFiniteNumber(firstValue(exif, ['FNumber'])),
    exposureTime: toFiniteNumber(firstValue(exif, ['ExposureTime'])),
    focalLength: toFiniteNumber(firstValue(exif, ['FocalLength'])),
    latitude: latitudeValue,
    longitude: longitudeValue,
    altitude: toFiniteNumber(firstValue(exif, ['GPSAltitude', 'altitude'])),
    pHash,
    derivatives,
  };
}

interface ProbeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
  disposition?: { attached_pic?: number };
  tags?: Record<string, string>;
  side_data_list?: Array<{ rotation?: number }>;
}

interface ProbeOutput {
  streams?: ProbeStream[];
  format?: { duration?: string; tags?: Record<string, string> };
}

function runBinary(
  command: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { maxBuffer: 16 * 1024 * 1024, windowsHide: true, timeout: timeoutMs },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || '').trim().split(/\r?\n/).slice(-3).join(' ');
          reject(new Error(detail ? `Media tool error: ${detail}` : `Media tool error: ${error.message}`));
          return;
        }
        resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

function streamRotation(stream: ProbeStream): number {
  for (const item of stream.side_data_list ?? []) {
    if (typeof item.rotation === 'number' && Number.isFinite(item.rotation)) return item.rotation;
  }
  const tagRotation = stream.tags?.rotate;
  if (tagRotation !== undefined) {
    const parsed = Number(tagRotation);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

async function extractPoster(inputPath: string, posterPath: string, durationMs: number | null): Promise<void> {
  if (!ffmpegPath) throw new Error('The ffmpeg binary is not available on this platform.');
  const seekSeconds = durationMs !== null && durationMs > 2000 ? 1 : 0;
  const runExtract = async (seek: number) => {
    const args = ['-v', 'error'];
    if (seek > 0) args.push('-ss', String(seek));
    args.push('-i', inputPath, '-frames:v', '1', '-q:v', '2', '-y', posterPath);
    await runBinary(ffmpegPath, args, PROCESS_TIMEOUT_MS);
    const stats = await fs.stat(posterPath);
    if (stats.size === 0) throw new Error('Poster frame extraction produced an empty file.');
  };
  try {
    await runExtract(seekSeconds);
  } catch (error) {
    if (seekSeconds === 0) throw error;
    await runExtract(0);
  }
}

async function processVideo(inputPath: string, tempDir: string): Promise<ProcessedAsset> {
  if (!ffmpegPath) throw new Error('The ffmpeg binary is not available on this platform.');
  const { stdout } = await runBinary(
    ffprobeStatic.path,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', inputPath],
    60_000,
  );
  let probe: ProbeOutput;
  try {
    probe = JSON.parse(stdout) as ProbeOutput;
  } catch {
    throw new Error('Could not read video metadata.');
  }
  const streams = probe.streams ?? [];
  const stream =
    streams.find((candidate) => candidate.codec_type === 'video' && !candidate.disposition?.attached_pic) ??
    streams.find((candidate) => candidate.codec_type === 'video');
  if (!stream) throw new Error('No video stream was found in the file.');

  const rawWidth = toFiniteNumber(stream.width);
  const rawHeight = toFiniteNumber(stream.height);
  if (!rawWidth || !rawHeight || rawWidth <= 0 || rawHeight <= 0) {
    throw new Error('Could not determine video dimensions.');
  }
  const rotation = streamRotation(stream);
  const swapDimensions = Math.abs(Math.round(rotation)) % 180 === 90;
  const width = clampInt(swapDimensions ? rawHeight : rawWidth);
  const height = clampInt(swapDimensions ? rawWidth : rawHeight);

  const durationSeconds = toFiniteNumber(probe.format?.duration ?? stream.duration);
  const durationMs =
    durationSeconds !== null && durationSeconds > 0
      ? clampInt(durationSeconds * 1000, 1, 2_147_483_647)
      : null;

  const posterPath = path.join(tempDir, 'poster.jpg');
  await extractPoster(inputPath, posterPath, durationMs);
  const derivatives = await makeWebpDerivatives(posterPath);
  const pHash = await computePerceptualHash(posterPath);
  const takenAt = parseDateValue(
    probe.format?.tags?.creation_time ?? stream.tags?.creation_time ?? probe.format?.tags?.date,
  );

  return {
    width,
    height,
    durationMs,
    takenAt,
    cameraMake: null,
    cameraModel: null,
    lensModel: null,
    iso: null,
    fNumber: null,
    exposureTime: null,
    focalLength: null,
    latitude: null,
    longitude: null,
    altitude: null,
    pHash,
    derivatives,
  };
}

async function persistProcessedAsset(asset: AssetRow, processed: ProcessedAsset): Promise<void> {
  const primary = await getPrimaryStorageLocation();
  const adapter = createAdapterForRow(primary);
  const now = new Date();
  const uploaded: Array<{
    kind: DerivativeKind;
    storageKey: string;
    width: number;
    height: number;
    sizeBytes: number;
  }> = [];

  for (const derivative of processed.derivatives) {
    const storageKey = `derivatives/${asset.id}/${derivative.kind}.webp`;
    await adapter.put(storageKey, Readable.from(derivative.buffer), {
      size: derivative.buffer.length,
      contentType: 'image/webp',
    });
    uploaded.push({
      kind: derivative.kind,
      storageKey,
      width: derivative.width,
      height: derivative.height,
      sizeBytes: derivative.buffer.length,
    });
  }

  await db.transaction(async (tx) => {
    for (const derivative of uploaded) {
      await tx
        .insert(assetDerivatives)
        .values({
          assetId: asset.id,
          kind: derivative.kind,
          storageLocationId: primary.id,
          storageKey: derivative.storageKey,
          mimeType: 'image/webp',
          width: derivative.width,
          height: derivative.height,
          sizeBytes: derivative.sizeBytes,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [assetDerivatives.assetId, assetDerivatives.kind],
          set: {
            storageLocationId: primary.id,
            storageKey: derivative.storageKey,
            mimeType: 'image/webp',
            width: derivative.width,
            height: derivative.height,
            sizeBytes: derivative.sizeBytes,
            updatedAt: now,
          },
        });
    }
    await tx
      .update(assets)
      .set({
        status: 'ready',
        processingError: null,
        width: processed.width,
        height: processed.height,
        durationMs: processed.durationMs,
        takenAt: processed.takenAt,
        cameraMake: processed.cameraMake,
        cameraModel: processed.cameraModel,
        lensModel: processed.lensModel,
        iso: processed.iso,
        fNumber: processed.fNumber,
        exposureTime: processed.exposureTime,
        focalLength: processed.focalLength,
        latitude: processed.latitude,
        longitude: processed.longitude,
        altitude: processed.altitude,
        pHash: processed.pHash,
        updatedAt: now,
      })
      .where(eq(assets.id, asset.id));
  });
}

export async function processAssetJob(assetId: string): Promise<void> {
  const [asset] = await db.select().from(assets).where(eq(assets.id, assetId)).limit(1);
  if (!asset) return;

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lumina-process-'));
  try {
    const [location] = await db
      .select()
      .from(storageLocations)
      .where(eq(storageLocations.id, asset.storageLocationId))
      .limit(1);
    if (!location) throw new Error('Storage location for this asset no longer exists.');
    const originalPath = path.join(tempDir, `original.${safeExtension(asset.filename)}`);

    const source = await (createAdapterForRow(location)).get(asset.storageKey);
    await pipeline(source.stream, createWriteStream(originalPath));

    const processed =
      asset.mediaType === 'video'
        ? await processVideo(originalPath, tempDir)
        : await processImage(originalPath);

    await persistProcessedAsset(asset, processed);
  } catch (error) {
    const message = errorText(error).slice(0, 500);
    await db
      .update(assets)
      .set({ status: 'failed', processingError: message, updatedAt: new Date() })
      .where(eq(assets.id, asset.id))
      .catch(() => undefined);
    throw error;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}


