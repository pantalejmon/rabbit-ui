import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { interpolateEnv, loadConfig, slugify } from '../src/platform/config/config.logic.js';
import { ConfigError } from '../src/platform/config/config.error.js';

function tmpFile(name: string, content: string) {
  const dir = mkdtempSync(join(tmpdir(), 'rabbit-ui-'));
  const file = join(dir, name);
  writeFileSync(file, content);
  return { dir, file };
}

describe('interpolateEnv', () => {
  it('replaces variables and defaults recursively', () => {
    expect(interpolateEnv({ a: ['${X}', '${Y:-fallback}'], b: 1 }, { X: 'x' })).toEqual({
      a: ['x', 'fallback'],
      b: 1,
    });
  });
  it('fails loudly on missing variables', () =>
    expect(() => interpolateEnv('${MISSING}', {})).toThrow(ConfigError));
});

describe('slugify', () => {
  it('produces ids', () => expect(slugify('Produkcja – Łódź #1')).toBe('produkcja-odz-1'));
});

describe('loadConfig', () => {
  it('uses safe defaults', () => {
    const config = loadConfig({ env: {} });
    expect(config.server).toMatchObject({ host: '127.0.0.1', port: 15680, readOnly: false });
    expect(config.connections).toEqual([]);
  });

  it('reads YAML, secrets from files and env overrides', () => {
    const { dir } = tmpFile('pw', 's3cret\n');
    const { file } = tmpFile(
      'c.yaml',
      `
server: { port: 9000 }
connections:
  - name: Prod EU
    managementUrl: https://mq.example.com
    username: \${MQ_USER}
    passwordFile: ${join(dir, 'pw')}
    environment: prod
`,
    );
    const config = loadConfig({
      configPath: file,
      env: { MQ_USER: 'ops', RABBIT_UI_READ_ONLY: 'true' },
    });
    expect(config.server.port).toBe(9000);
    expect(config.server.readOnly).toBe(true);
    expect(config.connections[0]).toMatchObject({
      id: 'prod-eu',
      username: 'ops',
      password: 's3cret',
      environment: 'prod',
    });
  });

  it('builds a quick-start connection from env', () => {
    const config = loadConfig({
      env: {
        RABBIT_UI_MANAGEMENT_URL: 'http://mq:15672',
        RABBIT_UI_USERNAME: 'u',
        RABBIT_UI_PASSWORD: 'p',
      },
    });
    expect(config.connections).toEqual([
      expect.objectContaining({ id: 'default', username: 'u', password: 'p' }),
    ]);
  });

  it('reads Prometheus URLs of the quick-start connection as a comma list', () => {
    const config = loadConfig({
      env: {
        RABBIT_UI_MANAGEMENT_URL: 'http://mq:15672',
        RABBIT_UI_PROMETHEUS_URLS: 'http://mq-1:15692, http://mq-2:15692,',
      },
    });
    expect(config.connections[0]?.prometheusUrls).toEqual([
      'http://mq-1:15692',
      'http://mq-2:15692',
    ]);
  });

  it('refuses Prometheus URLs with credentials or another scheme', () => {
    for (const url of ['http://u:p@mq:15692', 'ftp://mq:15692', 'mq:15692']) {
      expect(() =>
        loadConfig({
          env: { RABBIT_UI_MANAGEMENT_URL: 'http://mq', RABBIT_UI_PROMETHEUS_URLS: url },
        }),
      ).toThrow(/prometheusUrls\.0/);
    }
  });

  it('reads a Prometheus server with its token from a file', () => {
    const { dir } = tmpFile('prom-token', 'pr0m\n');
    const { file } = tmpFile(
      'c.yaml',
      `
connections:
  - name: Prod
    managementUrl: https://mq.example.com
    prometheusServer:
      url: https://prometheus.example.com
      selector: 'rabbitmq_cluster="prod"'
      tokenFile: ${join(dir, 'prom-token')}
`,
    );
    expect(loadConfig({ configPath: file, env: {} }).connections[0]?.prometheusServer).toEqual({
      url: 'https://prometheus.example.com',
      selector: 'rabbitmq_cluster="prod"',
      tokenFile: join(dir, 'prom-token'),
      token: 'pr0m',
    });
  });

  it('refuses a Prometheus server that cannot be used as configured', () => {
    const config = (server: string, extra = '') => {
      const { file } = tmpFile(
        'c.yaml',
        `connections:\n  - name: x\n    managementUrl: http://mq\n${extra}    prometheusServer: ${server}\n`,
      );
      return () => loadConfig({ configPath: file, env: {} });
    };
    expect(config("{ url: 'http://p:9090', selector: 'job=\"a\"}) or vector(1' }")).toThrow(
      /label matchers without braces/,
    );
    expect(config("{ url: 'http://u:p@p:9090' }")).toThrow(/without credentials/);
    expect(config("{ url: 'http://p:9090', username: u, token: t }")).toThrow(/either username/);
    expect(config("{ url: 'http://p:9090' }", '    prometheusUrls: [http://mq:15692]\n')).toThrow(
      /not both/,
    );
  });

  it('reports schema errors with paths', () => {
    const { file } = tmpFile('c.yaml', 'connections:\n  - name: x\n    environment: moon\n');
    expect(() => loadConfig({ configPath: file, env: {} })).toThrow(
      /connections\.0\.managementUrl/,
    );
  });

  it('rejects duplicate ids', () => {
    const { file } = tmpFile(
      'c.yaml',
      'connections:\n  - { name: A, managementUrl: a }\n  - { name: a, managementUrl: b }\n',
    );
    expect(() => loadConfig({ configPath: file, env: {} })).toThrow(/Duplicate connection id "a"/);
  });
});

describe('kubernetes discovery config', () => {
  it('is off by default and read-only for what it finds', () => {
    expect(loadConfig({ env: {} }).kubernetes.discovery).toMatchObject({
      enabled: false,
      namespaces: [],
      intervalSeconds: 60,
      readOnly: true,
      environment: 'other',
    });
  });

  it('turns on from the environment, with namespaces', () => {
    const discovery = loadConfig({
      env: {
        RABBIT_UI_KUBERNETES_DISCOVERY: 'true',
        RABBIT_UI_KUBERNETES_NAMESPACES: 'messaging, billing',
      },
    }).kubernetes.discovery;
    expect(discovery).toMatchObject({ enabled: true, namespaces: ['messaging', 'billing'] });
  });

  it('refuses to look more often than every 15 seconds', () => {
    const { file } = tmpFile('c.yaml', 'kubernetes:\n  discovery:\n    intervalSeconds: 5\n');
    expect(() => loadConfig({ configPath: file, env: {} })).toThrow(/intervalSeconds/);
  });

  it('lets broker sign-in check passwords against a connection discovery finds later', () => {
    const { file } = tmpFile(
      'c.yaml',
      'auth:\n  mode: rabbitmq\n  connection: k8s-messaging-orders\nkubernetes:\n  discovery:\n    enabled: true\n',
    );
    expect(loadConfig({ configPath: file, env: {} }).auth).toMatchObject({
      mode: 'rabbitmq',
      connection: 'k8s-messaging-orders',
    });
    const { file: none } = tmpFile(
      'c.yaml',
      'auth:\n  mode: rabbitmq\nkubernetes:\n  discovery:\n    enabled: true\n',
    );
    expect(() => loadConfig({ configPath: none, env: {} })).toThrow(
      /name a discovered one in auth\.connection/,
    );
  });
});
