import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepareLogFile } from '../src/log-file.logic.js';

const dataDir = () => mkdtempSync(join(tmpdir(), 'rabbit-ui-logs-'));

describe('prepareLogFile', () => {
  it('creates an empty log only its owner can read', () => {
    const file = prepareLogFile(dataDir());
    expect(file.endsWith(join('logs', 'server.log'))).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe('');
    if (process.platform !== 'win32') {
      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  it('keeps a log under the limit', () => {
    const dir = dataDir();
    const file = prepareLogFile(dir);
    writeFileSync(file, 'small\n');
    prepareLogFile(dir, 100);
    expect(readFileSync(file, 'utf8')).toBe('small\n');
  });

  it('moves a log over the limit aside, replacing the older one', () => {
    const dir = dataDir();
    const file = prepareLogFile(dir);
    writeFileSync(`${file}.1`, 'oldest\n');
    writeFileSync(file, 'x'.repeat(200));
    prepareLogFile(dir, 100);
    expect(readFileSync(file, 'utf8')).toBe('');
    expect(readFileSync(`${file}.1`, 'utf8')).toBe('x'.repeat(200));
  });
});
