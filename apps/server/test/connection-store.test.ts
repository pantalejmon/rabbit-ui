import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConnectionStore, type SecretVault } from '../src/modules/connections/connection-store.js';
import type { ConnectionConfig } from '../src/platform/config/config.js';

/** Stands in for the OS keychain: reversible, but nothing readable is left in the file. */
function fakeVault(key: string, name = 'test-keychain', staleKeys: string[] = []): SecretVault {
  return {
    name,
    seal: async (text) => `${key}:${Buffer.from(text).toString('base64')}`,
    open: async (sealed) => {
      const used = [key, ...staleKeys].find((k) => sealed.startsWith(`${k}:`));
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
const fileIn = (d: string) => join(d, 'connections.json');

describe('ConnectionStore', () => {
  it('keeps no secret readable in the file when a vault is there', async () => {
    const d = dir();
    await new ConnectionStore(d, fakeVault('k1')).save([PROD]);
    const text = readFileSync(fileIn(d), 'utf8');
    expect(text).not.toContain('s3cret-password');
    expect(text).not.toContain('amqp-secret');
    expect(JSON.parse(text)).toMatchObject({ sealedWith: 'test-keychain' });
    expect(statSync(fileIn(d)).mode & 0o777).toBe(0o600);
    expect(await new ConnectionStore(d, fakeVault('k1')).load()).toEqual({ connections: [PROD] });
  });

  it('saves plain JSON, mode 0600, without a vault – as the server always has', async () => {
    const d = dir();
    await new ConnectionStore(d, undefined).save([PROD]);
    expect(JSON.parse(readFileSync(fileIn(d), 'utf8'))).toEqual([PROD]);
    expect(statSync(fileIn(d)).mode & 0o777).toBe(0o600);
    expect(await new ConnectionStore(d, undefined).load()).toEqual({ connections: [PROD] });
  });

  it('encrypts a plain file as soon as a vault is there', async () => {
    const d = dir();
    writeFileSync(fileIn(d), JSON.stringify([PROD]));
    expect(await new ConnectionStore(d, fakeVault('k1')).load()).toEqual({ connections: [PROD] });
    expect(readFileSync(fileIn(d), 'utf8')).not.toContain('s3cret-password');
  });

  it('seals the file again when the keychain has a newer key', async () => {
    const d = dir();
    await new ConnectionStore(d, fakeVault('old')).save([PROD]);
    const rotated = fakeVault('new', 'test-keychain', ['old']);
    expect(await new ConnectionStore(d, rotated).load()).toEqual({ connections: [PROD] });
    expect(JSON.parse(readFileSync(fileIn(d), 'utf8')).data).toMatch(/^new:/);
  });

  it('moves a file it cannot decrypt aside instead of overwriting it later', async () => {
    const d = dir();
    await new ConnectionStore(d, fakeVault('k1')).save([PROD]);
    const sealed = readFileSync(fileIn(d), 'utf8');
    for (const store of [
      new ConnectionStore(d, fakeVault('another-key')),
      new ConnectionStore(d, fakeVault('k1', 'another-keychain')),
      new ConnectionStore(d, undefined),
    ]) {
      writeFileSync(fileIn(d), sealed);
      const loaded = await store.load();
      expect(loaded.connections).toEqual([]);
      expect(loaded.unreadableFile).toMatch(/^connections\.unreadable-.*\.json$/);
      expect(readFileSync(join(d, loaded.unreadableFile!), 'utf8')).toBe(sealed);
      expect(readdirSync(d)).not.toContain('connections.json');
    }
  });

  it('moves a damaged file aside', async () => {
    const d = dir();
    writeFileSync(fileIn(d), '[{"id": "prod",');
    expect((await new ConnectionStore(d, undefined).load()).unreadableFile).toBeDefined();
  });

  it('starts empty when nothing was saved', async () => {
    expect(await new ConnectionStore(dir(), fakeVault('k1')).load()).toEqual({ connections: [] });
  });
});
