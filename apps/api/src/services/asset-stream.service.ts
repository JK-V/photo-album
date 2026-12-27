import {
  ObjectNotFoundError,
  RangeNotSatisfiableError,
  type GetObjectResult,
} from '../storage/types.js';
import { HttpError } from '../lib/http-error.js';
import { parseRangeHeader } from '../lib/range.js';
import { createAdapterForRow, getStorageLocationRow } from './storage.service.js';

export interface AssetStreamTarget {
  storageLocationId: string;
  storageKey: string;
}

export type OpenAssetStreamResult =
  | { kind: 'stream'; result: GetObjectResult; totalSize: number; partial: boolean }
  | { kind: 'unsatisfiable'; totalSize: number };

function missingObjectError(): HttpError {
  return new HttpError(404, 'Stored file could not be found.', 'STORAGE_OBJECT_MISSING');
}

export async function openAssetStream(
  target: AssetStreamTarget,
  rangeHeader?: string,
): Promise<OpenAssetStreamResult> {
  const location = await getStorageLocationRow(target.storageLocationId);
  const adapter = createAdapterForRow(location);
  const wantsRange = Boolean(rangeHeader && rangeHeader.trim().toLowerCase().startsWith('bytes='));

  let parsedRange: ReturnType<typeof parseRangeHeader> = null;
  let totalSize: number | undefined;

  if (wantsRange) {
    let meta;
    try {
      meta = await adapter.head(target.storageKey);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Storage error';
      throw new HttpError(502, `Could not read stored file metadata: ${message}`, 'STORAGE_READ_FAILED');
    }
    if (!meta.exists || meta.size === undefined) throw missingObjectError();
    totalSize = meta.size;
    parsedRange = parseRangeHeader(rangeHeader, totalSize);
    if (parsedRange === 'invalid') return { kind: 'unsatisfiable', totalSize };
  }

  try {
    const result = await adapter.get(
      target.storageKey,
      parsedRange ? { range: parsedRange } : undefined,
    );
    return {
      kind: 'stream',
      result,
      totalSize: totalSize ?? result.contentLength,
      partial: parsedRange !== null,
    };
  } catch (error) {
    if (error instanceof ObjectNotFoundError) throw missingObjectError();
    if (error instanceof RangeNotSatisfiableError) {
      return { kind: 'unsatisfiable', totalSize: error.totalSize };
    }
    const message = error instanceof Error ? error.message : 'Storage error';
    throw new HttpError(502, `Could not read stored file: ${message}`, 'STORAGE_READ_FAILED');
  }
}
