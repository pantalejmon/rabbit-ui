import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config/config.logic.js';
import { ConfigError } from '../src/platform/config/config.error.js';

/** Broker users: alice and carol may use the management API, bob lacks the tag. */
const USERS: Record<string, { password: string; tags: string[] }> = {
  alice: { password: 'alice-pw', tags: ['management'] },
  carol: { password: 'carol-pw', tags: ['administrator'] },
  bob: { password: 'bob-pw', tags: [] },
};

let broker: Server;
let brokerUrl: string;
/** Who each request to the broker authenticated as. */
const seen: string[] = [];

beforeAll(async () => {
  broker = createServer((req, res) => {
    const [name = '', password] = Buffer.from(
      (req.headers.authorization ?? '').replace('Basic ', ''),
      'base64',
    )
      .toString()
      .split(':');
    seen.push(name);
    res.setHeader('content-type', 'application/json');
    const user = USERS[name];
    if (!user || user.password !== password) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: 'not_authorized', reason: 'Not_Authorized' }));
    }
    if (user.tags.length === 0) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: 'not_authorised', reason: 'Not management user' }));
    }
    const path = req.url!.split('?')[0];
    if (path === '/api/whoami') {
      return res.end(JSON.stringify({ name, tags: user.tags }));
    }
    if (path === '/api/overview') {
      return res.end(JSON.stringify({ rabbitmq_version: '4.1.0', cluster_name: 'fake' }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not_found', reason: 'Not Found' }));
  });
  await new Promise<void>((resolve) => broker.listen(0, '127.0.0.1', resolve));
  brokerUrl = `http://127.0.0.1:${(broker.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => broker.close(() => resolve())));

function load(yaml: string, env: Record<string, string> = {}) {
  const file = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-broker-login-')), 'c.yaml');
  writeFileSync(file, yaml);
  return loadConfig({ configPath: file, env: { RABBIT_UI_STATIC_DIR: '/nonexistent', ...env } });
}

const connection = (id: string, extra = '') =>
  `  - { id: ${id}, name: ${id}, managementUrl: '${'${BROKER}'}'${extra} }\n`;

describe('auth.mode rabbitmq config', () => {
  it('checks passwords against the first connection unless told otherwise', () => {
    const yaml = `auth: { mode: rabbitmq }\nconnections:\n${connection('a')}${connection('b')}`;
    expect(load(yaml, { BROKER: brokerUrl }).auth).toMatchObject({ connection: 'a' });
    const chosen = load(yaml.replace('mode: rabbitmq', 'mode: rabbitmq, connection: b'), {
      BROKER: brokerUrl,
    });
    expect(chosen.auth).toMatchObject({ connection: 'b' });
  });

  it('turns off adding connections in the UI', () => {
    const config = load(`auth: { mode: rabbitmq }\nconnections:\n${connection('a')}`, {
      BROKER: brokerUrl,
    });
    expect(config.server.allowConnectionEdit).toBe(false);
  });

  it('can be chosen with RABBIT_UI_AUTH_MODE for the quick-start connection', () => {
    const config = load('', {
      RABBIT_UI_AUTH_MODE: 'rabbitmq',
      RABBIT_UI_MANAGEMENT_URL: brokerUrl,
    });
    expect(config.auth).toMatchObject({ mode: 'rabbitmq', connection: 'default' });
  });

  it('refuses connections that bring their own credentials', () => {
    for (const extra of [
      ', username: admin',
      ', password: x',
      ', token: t',
      `, amqpUrl: 'amqp://admin:admin@localhost'`,
    ]) {
      expect(() =>
        load(`auth: { mode: rabbitmq }\nconnections:\n${connection('a', extra)}`, {
          BROKER: brokerUrl,
        }),
      ).toThrow(/remove the credentials of connection\(s\) "a"/);
    }
    // A URL without credentials is fine.
    load(`auth: { mode: rabbitmq }\nconnections:\n${connection('a', `, amqpUrl: 'amqp://h'`)}`, {
      BROKER: brokerUrl,
    });
  });

  it('needs a connection, and an existing one when named', () => {
    expect(() => load('auth: { mode: rabbitmq }')).toThrow(/needs at least one connection/);
    expect(() =>
      load(`auth: { mode: rabbitmq, connection: x }\nconnections:\n${connection('a')}`, {
        BROKER: brokerUrl,
      }),
    ).toThrow(ConfigError);
  });
});

describe('signing in with RabbitMQ credentials', () => {
  let app: FastifyInstance;
  let dataDir: string;

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'rabbit-ui-data-'));
    // Saved in an earlier run with another auth mode; must not lend its password to anyone.
    writeFileSync(
      join(dataDir, 'connections.json'),
      JSON.stringify([
        {
          id: 'saved',
          name: 'saved',
          managementUrl: brokerUrl,
          username: 'carol',
          password: 'carol-pw',
        },
      ]),
    );
    const config = load(`auth: { mode: rabbitmq }\nconnections:\n${connection('main')}`, {
      BROKER: brokerUrl,
      RABBIT_UI_DATA_DIR: dataDir,
    });
    app = await buildApp({ config, logger: false });
  });

  afterAll(() => app.close());

  const login = (username: string, password: string) =>
    app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } });
  const cookieOf = (res: LightMyRequestResponse) =>
    String(res.headers['set-cookie']).split(';')[0]!;

  it('tells the UI to ask for RabbitMQ credentials', async () => {
    expect((await app.inject('/api/auth/session')).json()).toEqual({ mode: 'rabbitmq' });
  });

  it('refuses a wrong password like any other sign-in', async () => {
    const res = await login('alice', 'nope');
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Wrong username or password.');
  });

  it('explains when the user exists but may not use the management interface', async () => {
    const res = await login('bob', 'bob-pw');
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toMatch(/management, monitoring or administrator tag/);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('acts as the signed-in broker user on every request', async () => {
    const alice = await login('alice', 'alice-pw');
    expect(alice.statusCode).toBe(200);
    expect(alice.json()).toMatchObject({ mode: 'rabbitmq', user: { name: 'alice' } });
    const carol = await login('carol', 'carol-pw');

    seen.length = 0;
    await app.inject({
      url: '/api/connections/main/overview',
      headers: { cookie: cookieOf(alice) },
    });
    await app.inject({
      url: '/api/connections/main/overview',
      headers: { cookie: cookieOf(carol) },
    });
    await app.inject({
      url: '/api/connections/main/overview',
      headers: { cookie: cookieOf(alice) },
    });
    expect(seen).toEqual(['alice', 'carol', 'alice']);
  });

  it('ignores connections saved in the data directory', async () => {
    const alice = await login('alice', 'alice-pw');
    const res = await app.inject({ url: '/api/connections', headers: { cookie: cookieOf(alice) } });
    expect(res.json().map((listed: { id: string }) => listed.id)).toEqual(['main']);
  });

  it('reports an unreachable broker as such, not as a wrong password', async () => {
    const config = load(`auth: { mode: rabbitmq }\nconnections:\n${connection('main')}`, {
      BROKER: 'http://127.0.0.1:1',
    });
    const down = await buildApp({ config, logger: false });
    const res = await down.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'alice', password: 'alice-pw' },
    });
    expect(res.statusCode).toBe(502);
    expect(res.json().message).toMatch(/RabbitMQ could not check the password/);
    await down.close();
  });
});
