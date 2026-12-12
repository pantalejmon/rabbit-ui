import { describe, expect, it } from 'vitest';
import {
  fmtBytes,
  fmtCompact,
  fmtDuration,
  fmtInt,
  fmtRate,
  pct,
} from '../src/platform/format/format.util';

describe('format', () => {
  it('integers use thin-space grouping', () => expect(fmtInt(1234567)).toBe('1 234 567'));
  it('handles missing values', () => {
    expect(fmtInt(undefined)).toBe('—');
    expect(fmtBytes(null)).toBe('—');
  });
  it('compacts large numbers', () => {
    expect(fmtCompact(9999)).toEqual({ value: '9 999', unit: '' });
    expect(fmtCompact(12_400)).toEqual({ value: '12.4', unit: 'k' });
    expect(fmtCompact(3_100_000)).toEqual({ value: '3.1', unit: 'M' });
  });
  it('formats binary sizes', () => {
    expect(fmtBytes(512)).toBe('512 B');
    expect(fmtBytes(1536)).toBe('1.5 KiB');
    expect(fmtBytes(144 * 1024 ** 2)).toBe('144 MiB');
  });
  it('formats durations', () => {
    expect(fmtDuration(42_000)).toBe('42s');
    expect(fmtDuration(3_720_000)).toBe('1h 02m');
    expect(fmtDuration(3 * 86_400_000 + 4 * 3_600_000)).toBe('3d 04h');
  });
  it('formats rates and percentages', () => {
    expect(fmtRate(0)).toBe('0/s');
    expect(fmtRate(2.345)).toBe('2.3/s');
    expect(pct(50, 200)).toBe(25);
    expect(pct(0, 10)).toBeUndefined();
  });
});
