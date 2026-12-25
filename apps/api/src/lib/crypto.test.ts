import { describe, expect, it } from 'vitest';
import { decryptJson, encryptJson } from './crypto.js';

const KEY = 'a'.repeat(64);

describe('credential encryption', () => {
  it('round-trips JSON values', () => {
    const secret = { accessKeyId: 'AKIAEXAMPLE', secretAccessKey: 'super-secret-value' };
    const encrypted = encryptJson(secret, KEY);
    expect(encrypted).not.toContain('super-secret-value');
    expect(encrypted.startsWith('v1.')).toBe(true);
    expect(decryptJson(encrypted, KEY)).toEqual(secret);
  });

  it('uses a fresh IV for every encryption', () => {
    const first = encryptJson({ value: 1 }, KEY);
    const second = encryptJson({ value: 1 }, KEY);
    expect(first).not.toBe(second);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptJson({ accessKeyId: 'abc' }, KEY);
    const parts = encrypted.split('.');
    parts[3] = `${parts[3].slice(0, -2)}xx`;
    expect(() => decryptJson(parts.join('.'), KEY)).toThrow();
  });

  it('rejects a wrong key', () => {
    const encrypted = encryptJson({ accessKeyId: 'abc' }, KEY);
    expect(() => decryptJson(encrypted, 'b'.repeat(64))).toThrow();
  });

  it('validates key length', () => {
    expect(() => encryptJson({ a: 1 }, 'short')).toThrow(/64 hex/);
  });
});
