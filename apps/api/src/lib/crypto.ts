import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const IV_BYTES = 12;
const ALGORITHM = 'aes-256-gcm';

function toKey(keyHex: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new Error('Encryption key must be 64 hex characters (32 bytes).');
  }
  return Buffer.from(keyHex, 'hex');
}

/**
 * Encrypts any JSON-serializable value with AES-256-GCM.
 * Output format: v1.<iv>.<authTag>.<ciphertext> (base64url segments).
 */
export function encryptJson(value: unknown, keyHex: string): string {
  const key = toKey(keyHex);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), authTag.toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function decryptJson<T>(payload: string, keyHex: string): T {
  const key = toKey(keyHex);
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Unsupported encrypted payload format.');
  }
  const [, ivPart, tagPart, cipherPart] = parts;
  const iv = Buffer.from(ivPart, 'base64url');
  const authTag = Buffer.from(tagPart, 'base64url');
  const encrypted = Buffer.from(cipherPart, 'base64url');
  if (iv.length !== IV_BYTES) {
    throw new Error('Invalid encrypted payload IV.');
  }
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}
