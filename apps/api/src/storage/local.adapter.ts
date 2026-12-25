import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  ObjectNotFoundError,
  RangeNotSatisfiableError,
  type GetObjectOptions,
  type GetObjectResult,
  type ObjectMeta,
  type PutObjectOptions,
  type StorageAdapter,
} from './types.js';

const SAFE_KEY = /^[a-zA-Z0-9._/-]+$/;

export function assertSafeStorageKey(key: string): string {
  if (!key || key.startsWith('/') || key.includes('\\') || key.includes('\0') || !SAFE_KEY.test(key)) {
    throw new Error('Invalid storage key');
  }
  const segments = key.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error('Invalid storage key');
  }
  return key;
}

export class LocalStorageAdapter implements StorageAdapter {
  readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  resolve(key: string): string {
    const safe = assertSafeStorageKey(key);
    const full = path.resolve(this.root, safe);
    if (full !== this.root && !full.startsWith(this.root + path.sep)) {
      throw new Error('Storage key escapes storage root');
    }
    return full;
  }

  async put(key: string, body: Readable, options?: PutObjectOptions): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    const temp = `${full}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      await pipeline(body, createWriteStream(temp));
      if (options?.size !== undefined) {
        const stats = await fs.stat(temp);
        if (stats.size !== options.size) {
          throw new Error(`Size mismatch while writing ${key}: expected ${options.size}, got ${stats.size}`);
        }
      }
      await fs.rename(temp, full);
    } catch (error) {
      await fs.rm(temp, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  async get(key: string, options?: GetObjectOptions): Promise<GetObjectResult> {
    const full = this.resolve(key);
    let stats;
    try {
      stats = await fs.stat(full);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ObjectNotFoundError(key);
      throw error;
    }

    if (!options?.range) {
      return {
        stream: createReadStream(full),
        contentLength: stats.size,
      };
    }

    const total = stats.size;
    const start = Math.max(0, options.range.start);
    const end = Math.min(total - 1, options.range.end);
    if (total === 0 || start > end || start >= total) {
      throw new RangeNotSatisfiableError(total);
    }

    return {
      stream: createReadStream(full, { start, end }),
      contentLength: end - start + 1,
      contentRange: `bytes ${start}-${end}/${total}`,
    };
  }

  async delete(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }

  async head(key: string): Promise<ObjectMeta> {
    try {
      const stats = await fs.stat(this.resolve(key));
      return { exists: true, size: stats.size };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { exists: false };
      throw error;
    }
  }

  async test(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    const probe = path.join(this.root, `.lumina-write-test-${randomBytes(6).toString('hex')}`);
    const payload = `lumina-${Date.now()}`;
    try {
      await fs.writeFile(probe, payload, 'utf8');
      const readBack = await fs.readFile(probe, 'utf8');
      if (readBack !== payload) throw new Error('Local storage write verification failed');
    } finally {
      await fs.rm(probe, { force: true }).catch(() => undefined);
    }
  }
}
