import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computePerceptualHash, dctHashFromGrayscale, hammingDistanceHex } from './phash.js';

describe('perceptual hash', () => {
  it('returns a 64-bit hash for a uniform grayscale image', () => {
    const hash = dctHashFromGrayscale(new Uint8Array(32 * 32).fill(128));
    expect(hash).toBe('8000000000000000');
  });

  it('is deterministic and distinguishes horizontal from vertical gradients', () => {
    const horizontal = new Uint8Array(32 * 32);
    const vertical = new Uint8Array(32 * 32);
    for (let y = 0; y < 32; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        horizontal[y * 32 + x] = Math.round(128 + 100 * Math.sin(x / 2.5));
        vertical[y * 32 + x] = Math.round(128 + 100 * Math.sin(y / 2.5));
      }
    }
    const first = dctHashFromGrayscale(horizontal);
    expect(first).toHaveLength(16);
    expect(first).toBe(dctHashFromGrayscale(horizontal));
    expect(first).not.toBe(dctHashFromGrayscale(vertical));
  });

  it('computes hamming distance between hex hashes', () => {
    expect(hammingDistanceHex('0000000000000000', '0000000000000000')).toBe(0);
    expect(hammingDistanceHex('0000000000000000', 'ffffffffffffffff')).toBe(64);
    expect(hammingDistanceHex('000000000000000f', '00000000000000f0')).toBe(8);
  });
});

describe('computePerceptualHash', () => {
  let tempDir: string;
  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lumina-phash-test-'));
  });
  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('hashes a generated image with the same DCT pipeline', async () => {
    const width = 64;
    const height = 64;
    const pixels = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 3;
        const value = Math.round((x / (width - 1)) * 200 + 20);
        pixels[offset] = value;
        pixels[offset + 1] = value;
        pixels[offset + 2] = value;
      }
    }
    const imagePath = path.join(tempDir, 'gradient.png');
    await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toFile(imagePath);
    const hash = await computePerceptualHash(imagePath);
    expect(hash).toHaveLength(16);
    expect(hash).not.toBe('0000000000000000');
    expect(hash).toBe(await computePerceptualHash(imagePath));
  });
});


