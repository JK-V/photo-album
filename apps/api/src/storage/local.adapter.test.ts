import { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStorageAdapter, assertSafeStorageKey } from './local.adapter.js';
import { ObjectNotFoundError } from './types.js';

async function streamToString(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

describe('LocalStorageAdapter', () => {
  let root: string;
  let adapter: LocalStorageAdapter;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'lumina-local-test-'));
    adapter = new LocalStorageAdapter(root);
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('puts, heads, gets, ranges, deletes and tests an object', async () => {
    const payload = Buffer.from('0123456789abcdef');
    await adapter.put('originals/ab/test.bin', Readable.from(payload), { size: payload.length });
    expect(await adapter.head('originals/ab/test.bin')).toEqual({ exists: true, size: 16 });

    const whole = await adapter.get('originals/ab/test.bin');
    expect(whole.contentLength).toBe(16);
    expect(await streamToString(whole.stream)).toBe('0123456789abcdef');

    const partial = await adapter.get('originals/ab/test.bin', { range: { start: 4, end: 9 } });
    expect(partial.contentLength).toBe(6);
    expect(partial.contentRange).toBe('bytes 4-9/16');
    expect(await streamToString(partial.stream)).toBe('456789');

    await adapter.delete('originals/ab/test.bin');
    expect(await adapter.head('originals/ab/test.bin')).toEqual({ exists: false });
    await expect(adapter.get('originals/ab/test.bin')).rejects.toBeInstanceOf(ObjectNotFoundError);
    await adapter.test();
  });

  it('rejects unsafe keys', async () => {
    expect(() => assertSafeStorageKey('../escape')).toThrow();
    expect(() => assertSafeStorageKey('/absolute/path')).toThrow();
    expect(() => assertSafeStorageKey('a\\b')).toThrow();
    expect(() => assertSafeStorageKey('a//b')).toThrow();
    expect(() => assertSafeStorageKey('valid/key-1.webp')).not.toThrow();
  });

  it('cleans up temporary files when size verification fails', async () => {
    await expect(
      adapter.put('originals/cd/mismatch.bin', Readable.from(Buffer.from('abc')), { size: 99 }),
    ).rejects.toThrow(/Size mismatch/);
    const files = await fs.readdir(path.join(root, 'originals/cd')).catch(() => []);
    expect(files).toEqual([]);
  });
});
