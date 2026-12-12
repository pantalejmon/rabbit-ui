import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_FILE_NAME, desktopConfig } from '../src/desktop-config.logic.js';

const dataDir = () => mkdtempSync(join(tmpdir(), 'rabbit-ui-desktop-'));
const options = (dir: string, env: NodeJS.ProcessEnv = {}) => ({
  dataDir: dir,
  token: 'secret-token',
  user: 'jan',
  env,
});

describe('desktopConfig', () => {
  it('serves the window only: loopback, a free port, the token', () => {
    const dir = dataDir();
    const config = desktopConfig(options(dir));
    expect(config.server).toMatchObject({ host: '127.0.0.1', port: 0, dataDir: dir });
    expect(config.auth).toEqual({ mode: 'desktop', token: 'secret-token', user: 'jan' });
    expect(config.connections).toEqual([]);
  });

  it('serves the UI shipped with an installed app, whatever the config file says', () => {
    const dir = dataDir();
    writeFileSync(join(dir, CONFIG_FILE_NAME), 'server: { uiDir: ./elsewhere }\n');
    const config = desktopConfig({ ...options(dir), uiDir: '/opt/rabbit-ui/resources/ui' });
    expect(config.server.uiDir).toBe('/opt/rabbit-ui/resources/ui');
  });

  it('reads the config file in the data directory, but not its address or sign-in', () => {
    const dir = dataDir();
    writeFileSync(
      join(dir, CONFIG_FILE_NAME),
      `server: { host: 0.0.0.0, port: 8080, readOnly: true, trustProxy: true }
auth: { mode: none, allowRemote: true }
connections:
  - name: Production
    managementUrl: https://rabbit.example.com
    environment: prod
`,
    );
    const config = desktopConfig(options(dir));
    expect(config.server).toMatchObject({
      host: '127.0.0.1',
      port: 0,
      readOnly: true,
      trustProxy: false,
    });
    expect(config.auth.mode).toBe('desktop');
    expect(config.connections).toEqual([
      expect.objectContaining({ id: 'production', environment: 'prod' }),
    ]);
  });

  it('takes the quick-start variables, never their address', () => {
    const config = desktopConfig(
      options(dataDir(), {
        RABBIT_UI_MANAGEMENT_URL: 'http://localhost:15672',
        RABBIT_UI_HOST: '0.0.0.0',
        RABBIT_UI_PORT: '80',
      }),
    );
    expect(config.server).toMatchObject({ host: '127.0.0.1', port: 0 });
    expect(config.connections).toEqual([expect.objectContaining({ id: 'default' })]);
  });
});
