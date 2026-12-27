import type { ByteRange } from '../storage/types.js';

export type ParsedRange = ByteRange | 'invalid' | null;

export function parseRangeHeader(headerValue: string | undefined, totalSize: number): ParsedRange {
  if (!headerValue) return null;
  const header = headerValue.trim();
  if (!header) return null;
  if (!header.toLowerCase().startsWith('bytes=')) return null;
  const spec = header.slice(6).trim();
  if (!spec || spec.includes(',')) return 'invalid';
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) return 'invalid';
  const [, startText, endText] = match;
  if (startText === '' && endText === '') return 'invalid';
  if (totalSize <= 0) return 'invalid';

  if (startText === '') {
    const suffixLength = Number(endText);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return 'invalid';
    const start = Math.max(0, totalSize - suffixLength);
    return { start, end: totalSize - 1 };
  }

  const start = Number(startText);
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize) return 'invalid';
  let end = endText === '' ? totalSize - 1 : Number(endText);
  if (!Number.isSafeInteger(end) || end < start) return 'invalid';
  end = Math.min(end, totalSize - 1);
  return { start, end };
}
