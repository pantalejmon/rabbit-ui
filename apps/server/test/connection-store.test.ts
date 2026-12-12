import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConnectionStore } from '../src/modules/connections/connection-store.js';
import type { SecretVault } from '../src/modules/connections/connection-store.dto.js';
import type { ConnectionConfig } from '../src/platform/config/config.dto.js';

/** Stands in for the OS keychain: reversible, but nothing readable is left in the file. */
function fakeVault(key: string, name = 'test-keychain', staleKeys: string[] = []): SecretVault {
  return {
    name,
    seal: async (text) => `${key}:${Buffer.from(text).toString('base64')}`,
    open: async (sealed) => {
      const used = [key, ...staleKeys].find((prefix) => sealed.startsWith(`${prefix}:`));
      if (used === undefined) {
        throw new Error('wrong key');
      }
      const text = Buffer.from(sealed.slice(used.length + 1), 'base64').toString();
      return { text, stale: used !== key };
    },
  };
}

const PROD: ConnectionConfig = {
  id: 'prod',
  name: 'Production',
  managementUrl: 'https://rabbit.example.com',
  amqpUrl: 'amqps://app:amqp-secret@rabbit.example.com',
  username: 'monitoring',
  password: 's3cret-password',
  environment: 'prod',
  readOnly: false,
};

const dir = () => mkdtempSync(join(tmpdir(), 'rabbit-ui-store-'));
const fileIn = (dataDir: string) => join(dataDir, 'connections.json');

describe('ConnectionStore', () => {
  it('keeps no secret readable in the file when a vault is there', async () => {
    const dataDir = dir();
    await new ConnectionStore(dataDir, fakeVault('k1')).save([PROD]);
    const text = readFileSync(fileIn(dataDir), 'utf8');
    expect(text).not.toContain('s3cret-password');
    expect(text).not.toContain('amqp-secret');
    expect(JSON.parse(text)).toMatchObject({ sealedWith: 'test-keychain' });
    expect(statSync(fileIn(dataDir)).mode & 0o777).toBe(0o600);
    expect(await new ConnectionStore(dataDir, fakeVault('k1')).load()).toEqual({
      connections: [PROD],
    });
  });

  it('saves plain JSON, mode 0600, without a vault – as the server always has', async () => {
    const dataDir = dir();
    await new ConnectionStore(dataDir, undefined).save([PROD]);
    expect(JSON.parse(readFileSync(fileIn(dataDir), 'utf8'))).toEqual([PROD]);
    expect(statSync(fileIn(dataDir)).mode & 0o777).toBe(0o600);
    expect(await new ConnectionStore(dataDir, undefined).load()).toEqual({ connections: [PROD] });
  });

  it('encrypts a plain file as soon as a vault is there', async () => {
    const dataDir = dir();
    writeFileSync(fileIn(dataDir), JSON.stringify([PROD]));
    expect(await new ConnectionStore(dataDir, fakeVault('k1')).load()).toEqual({
      connections: [PROD],
    });
    expect(readFileSync(fileIn(dataDir), 'utf8')).not.toContain('s3cret-password');
  });

  it('seals the file again when the keychain has a newer key', async () => {
    const dataDir = dir();
    await new ConnectionStore(dataDir, fakeVault('old')).save([PROD]);
    const rotated = fakeVault('new', 'test-keychain', ['old']);
    expect(await new ConnectionStore(dataDir, rotated).load()).toEqual({ connections: [PROD] });
    expect(JSON.parse(readFileSync(fileIn(dataDir), 'utf8')).data).toMatch(/^new:/);
  });

  it('moves a file it cannot decrypt aside instead of overwriting it later', async () => {
    const dataDir = dir();
    await new ConnectionStore(dataDir, fakeVault('k1')).save([PROD]);
    const sealed = readFileSync(fileIn(dataDir), 'utf8');
    for (const store of [
      new ConnectionStore(dataDir, fakeVault('another-key')),
      new ConnectionStore(dataDir, fakeVault('k1', 'another-keychain')),
      new ConnectionStore(dataDir, undefined),
    ]) {
      writeFileSync(fileIn(dataDir), sealed);
      const loaded = await store.load();
      expect(loaded.connections).toEqual([]);
      expect(loaded.unreadableFile).toMatch(/^connections\.unreadable-.*\.json$/);
      expect(readFileSync(join(dataDir, loaded.unreadableFile!), 'utf8')).toBe(sealed);
      expect(readdirSync(dataDir)).not.toContain('connections.json');
    }
  });

  it('moves a damaged file aside', async () => {
    const dataDir = dir();
    writeFileSync(fileIn(dataDir), '[{"id": "prod",');
    expect((await new ConnectionStore(dataDir, undefined).load()).unreadableFile).toBeDefined();
  });

  it('starts empty when nothing was saved', async () => {
    expect(await new ConnectionStore(dir(), fakeVault('k1')).load()).toEqual({ connections: [] });
  });
});
