import { describe, expect, it } from 'vitest';
import { parseRangeHeader } from './range.js';

describe('parseRangeHeader', () => {
  it('returns null when no range or an unknown unit is provided', () => {
    expect(parseRangeHeader(undefined, 100)).toBeNull();
    expect(parseRangeHeader('', 100)).toBeNull();
    expect(parseRangeHeader('items=0-5', 100)).toBeNull();
  });

  it('parses closed, open-ended, suffix, and clamped ranges', () => {
    expect(parseRangeHeader('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseRangeHeader('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRangeHeader('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRangeHeader('bytes=-500', 100)).toEqual({ start: 0, end: 99 });
    expect(parseRangeHeader('bytes=50-500', 100)).toEqual({ start: 50, end: 99 });
    expect(parseRangeHeader('BYTES=5-9', 100)).toEqual({ start: 5, end: 9 });
  });

  it('rejects malformed, multi-range, and unsatisfiable ranges', () => {
    expect(parseRangeHeader('bytes=-', 100)).toBe('invalid');
    expect(parseRangeHeader('bytes=abc-def', 100)).toBe('invalid');
    expect(parseRangeHeader('bytes=0-1,4-5', 100)).toBe('invalid');
    expect(parseRangeHeader('bytes=100-', 100)).toBe('invalid');
    expect(parseRangeHeader('bytes=20-10', 100)).toBe('invalid');
    expect(parseRangeHeader('bytes=-0', 100)).toBe('invalid');
    expect(parseRangeHeader('bytes=0-0', 0)).toBe('invalid');
  });
});
