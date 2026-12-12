import { describe, expect, it } from 'vitest';
import { compareVersions, parseVersion, versionAtLeast } from '../src/management/version.util.js';

describe('version', () => {
  it('parses variants', () => {
    expect(parseVersion('4.1.0')).toEqual([4, 1, 0]);
    expect(parseVersion('3.13.7+1.g1234')).toEqual([3, 13, 7]);
    expect(parseVersion('4.2')).toEqual([4, 2, 0]);
    expect(parseVersion('garbage')).toBeUndefined();
  });
  it('compares numerically, not lexically', () => {
    expect(compareVersions('3.13.0', '3.9.0')).toBeGreaterThan(0);
    expect(versionAtLeast('4.0.1', '4.0.0')).toBe(true);
    expect(versionAtLeast('3.12.14', '3.13.0')).toBe(false);
  });
});
