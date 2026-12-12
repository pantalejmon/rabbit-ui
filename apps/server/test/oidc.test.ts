import type { SessionInfo } from '@rabbit-ui/core/platform/auth-contract.dto';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { safeReturnTo } from '../src/platform/auth/return-to.logic.js';
import { loadConfig } from '../src/platform/config/config.logic.js';

const PUBLIC_URL = 'https://rabbit-ui.example.com';
const CLIENT_ID = 'rabbit-ui';

/** A minimal OpenID provider: discovery, JWKS, and a token endpoint that checks PKCE. */
class FakeProvider {
  readonly keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  private readonly codes = new Map<string, { nonce: string; challenge: string; claims: object }>();
  private server!: Server;
  issuer = '';
  tokenRequests = 0;

  async start() {
    this.server = createServer((req, res) => {
      let body = '';
      req.on('data', (buffer: Buffer) => (body += buffer.toString()));
      req.on('end', () => this.handle(req.url ?? '', body, res));
    });
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.issuer = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop() {
    return new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  /** What the provider does when the user signs in: a code for the authorization request. */
  authorize(authorizationUrl: string, claims: object): string {
    const params = new URL(authorizationUrl).searchParams;
    const code = randomUUID();
    this.codes.set(code, {
      nonce: params.get('nonce')!,
      challenge: params.get('code_challenge')!,
      claims,
    });
    return code;
  }

  private handle(url: string, body: string, res: ServerResponse) {
    const json = (status: number, data: object) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    if (url === '/.well-known/openid-configuration') {
      return json(200, {
        issuer: this.issuer,
        authorization_endpoint: `${this.issuer}/authorize`,
        token_endpoint: `${this.issuer}/token`,
        jwks_uri: `${this.issuer}/jwks`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        code_challenge_methods_supported: ['S256'],
      });
    }
    if (url === '/jwks') {
      return json(200, {
        keys: [
          { ...this.keys.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' },
        ],
      });
    }
    if (url === '/token') {
      this.tokenRequests++;
      const form = new URLSearchParams(body);
      const grant = this.codes.get(form.get('code') ?? '');
      this.codes.delete(form.get('code') ?? '');
      const verifier = form.get('code_verifier') ?? '';
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      if (!grant || challenge !== grant.challenge) {
        return json(400, { error: 'invalid_grant' });
      }
      return json(200, {
        access_token: 'at',
        token_type: 'Bearer',
        expires_in: 300,
        id_token: this.idToken({ nonce: grant.nonce, ...grant.claims }),
      });
    }
    json(404, {});
  }

  private idToken(claims: object): string {
    const now = Math.floor(Date.now() / 1000);
    const enc = (payload: object) => Buffer.from(JSON.stringify(payload)).toString('base64url');
    const head = enc({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
    const payload = enc({
      iss: this.issuer,
      aud: CLIENT_ID,
      iat: now,
      exp: now + 300,
      sub: 'u-1',
      ...claims,
    });
    const signature = sign('sha256', Buffer.from(`${head}.${payload}`), this.keys.privateKey);
    return `${head}.${payload}.${signature.toString('base64url')}`;
  }
}

const provider = new FakeProvider();
beforeAll(() => provider.start());
afterAll(() => provider.stop());

function configFile(yaml: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-oidc-')), 'c.yaml');
  writeFileSync(file, yaml);
  return file;
}

async function oidcApp(extra = ''): Promise<FastifyInstance> {
  const config = loadConfig({
    configPath: configFile(`auth:
  mode: oidc
  issuer: ${provider.issuer}
  clientId: ${CLIENT_ID}
  clientSecret: s3cret
  publicUrl: ${PUBLIC_URL}/
  providerName: Keycloak
  allowHttp: true
${extra}`),
    env: { RABBIT_UI_STATIC_DIR: '/nonexistent', RABBIT_UI_HOST: '0.0.0.0' },
  });
  return buildApp({ config, logger: false });
}

const cookie = (res: LightMyRequestResponse, name: string) => {
  const all = [res.headers['set-cookie'] ?? []].flat();
  return all.find((header) => header.startsWith(`${name}=`))?.split(';')[0];
};

/** Starts a sign-in and lets the provider answer for a user with `claims`. */
async function signIn(app: FastifyInstance, claims: object, returnTo = '/') {
  const start = await app.inject(`/api/auth/oidc/start?returnTo=${encodeURIComponent(returnTo)}`);
  const authorizationUrl = String(start.headers.location);
  const flow = cookie(start, 'rabbit_ui_oidc_flow')!;
  const code = provider.authorize(authorizationUrl, claims);
  const state = new URL(authorizationUrl).searchParams.get('state')!;
  const callback = `/api/auth/oidc/callback?code=${code}&state=${state}`;
  const res = await app.inject({ url: callback, headers: { cookie: flow } });
  return { start, res, callback, flow };
}

describe('OIDC sign-in', () => {
  it('redirects to the provider with PKCE, state, nonce and the configured redirect URI', async () => {
    const app = await oidcApp();
    const start = await app.inject('/api/auth/oidc/start?returnTo=/c/x/topology');
    expect(start.statusCode).toBe(302);
    const url = new URL(String(start.headers.location));
    expect(`${url.origin}${url.pathname}`).toBe(`${provider.issuer}/authorize`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: CLIENT_ID,
      response_type: 'code',
      redirect_uri: `${PUBLIC_URL}/api/auth/oidc/callback`,
      scope: 'openid profile email',
      code_challenge_method: 'S256',
      state: expect.any(String),
      nonce: expect.any(String),
      code_challenge: expect.any(String),
    });
    expect(String(start.headers['set-cookie'])).toMatch(
      /^rabbit_ui_oidc_flow=[\w-]{40,}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600$/,
    );
  });

  it('signs the user in and returns to the page they came from', async () => {
    const app = await oidcApp();
    const { res } = await signIn(app, { preferred_username: 'alice' }, '/c/x/topology?vhost=shop');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/c/x/topology?vhost=shop');
    const session = cookie(res, 'rabbit_ui_session')!;
    expect(cookie(res, 'rabbit_ui_oidc_flow')).toBe('rabbit_ui_oidc_flow='); // cleared
    const info = (
      await app.inject({ url: '/api/auth/session', headers: { cookie: session } })
    ).json<SessionInfo>();
    expect(info).toMatchObject({ mode: 'oidc', providerName: 'Keycloak', user: { name: 'alice' } });
    expect(
      (await app.inject({ url: '/api/connections', headers: { cookie: session } })).statusCode,
    ).toBe(200);
  });

  it('signs out into a sign-in page that still knows the provider', async () => {
    const app = await oidcApp();
    const { res } = await signIn(app, { preferred_username: 'alice' });
    const session = cookie(res, 'rabbit_ui_session')!;
    const { csrfToken } = (
      await app.inject({ url: '/api/auth/session', headers: { cookie: session } })
    ).json<SessionInfo>();
    const out = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: session, 'x-csrf-token': csrfToken! },
    });
    expect(out.json()).toEqual({ mode: 'oidc', providerName: 'Keycloak' });
  });

  it('falls back to the e-mail address when the username claim is missing', async () => {
    const app = await oidcApp();
    const { res } = await signIn(app, { email: 'bob@example.com' });
    const info = (
      await app.inject({
        url: '/api/auth/session',
        headers: { cookie: cookie(res, 'rabbit_ui_session')! },
      })
    ).json<SessionInfo>();
    expect(info.user).toEqual({ name: 'bob@example.com' });
  });

  it('completes a callback only in the browser that started the sign-in', async () => {
    const app = await oidcApp();
    const { callback } = await signIn(app, { preferred_username: 'mallory' });
    const replay = await app.inject(callback); // e.g. a link an attacker sends, without the flow cookie
    expect(replay.headers.location).toBe('/?authError=expired');
    expect(cookie(replay, 'rabbit_ui_session')).toBeUndefined();
  });

  it('uses each sign-in once', async () => {
    const app = await oidcApp();
    const { callback, flow } = await signIn(app, { preferred_username: 'alice' });
    const again = await app.inject({ url: callback, headers: { cookie: flow } });
    expect(again.headers.location).toBe('/?authError=expired');
  });

  it('refuses a callback whose state does not match', async () => {
    const app = await oidcApp();
    const start = await app.inject('/api/auth/oidc/start');
    const code = provider.authorize(String(start.headers.location), { preferred_username: 'a' });
    const res = await app.inject({
      url: `/api/auth/oidc/callback?code=${code}&state=forged`,
      headers: { cookie: cookie(start, 'rabbit_ui_oidc_flow')! },
    });
    expect(res.headers.location).toBe('/?authError=failed');
    expect(cookie(res, 'rabbit_ui_session')).toBeUndefined();
  });

  it('reports a refusal by the provider as denied', async () => {
    const app = await oidcApp();
    const start = await app.inject('/api/auth/oidc/start');
    const state = new URL(String(start.headers.location)).searchParams.get('state');
    const res = await app.inject({
      url: `/api/auth/oidc/callback?error=access_denied&state=${state}`,
      headers: { cookie: cookie(start, 'rabbit_ui_oidc_flow')! },
    });
    expect(res.headers.location).toBe('/?authError=denied');
  });

  it('admits only members of the allowed groups', async () => {
    const app = await oidcApp('  allowedGroups: [rabbit-admins, rabbit-ops]');
    const outsider = await signIn(app, { preferred_username: 'eve', groups: ['developers'] });
    expect(outsider.res.headers.location).toBe('/?authError=denied');
    expect(cookie(outsider.res, 'rabbit_ui_session')).toBeUndefined();
    const member = await signIn(app, {
      preferred_username: 'olga',
      groups: ['developers', 'rabbit-ops'],
    });
    expect(member.res.headers.location).toBe('/');
    expect(cookie(member.res, 'rabbit_ui_session')).toBeDefined();
  });

  it('never redirects to another site after signing in', async () => {
    const app = await oidcApp();
    const { res } = await signIn(app, { preferred_username: 'alice' }, 'https://evil.example/');
    expect(res.headers.location).toBe('/');
  });

  it('has no password sign-in', async () => {
    const app = await oidcApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'a', password: 'b' },
    });
    expect(res.statusCode).not.toBe(200);
  });

  it('keeps running while the provider is unreachable', async () => {
    const config = loadConfig({
      configPath: configFile(`auth:
  mode: oidc
  issuer: http://127.0.0.1:1
  clientId: x
  publicUrl: ${PUBLIC_URL}
  allowHttp: true`),
      env: { RABBIT_UI_STATIC_DIR: '/nonexistent' },
    });
    const app = await buildApp({ config, logger: false });
    const start = await app.inject('/api/auth/oidc/start');
    expect(start.statusCode).toBe(302);
    expect(start.headers.location).toBe('/?authError=failed');
    expect((await app.inject('/api/auth/session')).json()).toMatchObject({ mode: 'oidc' });
  });
});

describe('safeReturnTo', () => {
  it('keeps paths on this server', () => {
    expect(safeReturnTo('/c/a/topology?vhost=%2F')).toBe('/c/a/topology?vhost=%2F');
  });
  it.each([
    'https://evil.example/',
    '//evil.example/',
    '/\\evil.example',
    'javascript:alert(1)',
    '',
    undefined,
    ['/a'],
    `/${'a'.repeat(3000)}`,
  ])('replaces %j with /', (value) => {
    expect(safeReturnTo(value)).toBe('/');
  });
});

describe('OIDC config', () => {
  const load = (yaml: string) => loadConfig({ configPath: configFile(yaml), env: {} });

  it('requires https for the issuer unless allowHttp is set', () => {
    expect(() =>
      load('auth: { mode: oidc, issuer: "http://idp", clientId: x, publicUrl: "https://r" }'),
    ).toThrow(/must use https/);
  });

  it('reads the client secret from a file and applies defaults', () => {
    const secret = join(mkdtempSync(join(tmpdir(), 'rabbit-ui-secret-')), 's');
    writeFileSync(secret, 'from-file\n');
    const config = load(
      `auth: { mode: oidc, issuer: "https://idp", clientId: x, clientSecretFile: ${secret}, publicUrl: "https://r/" }`,
    );
    expect(config.auth).toMatchObject({
      mode: 'oidc',
      clientSecret: 'from-file',
      publicUrl: 'https://r',
      scopes: ['openid', 'profile', 'email'],
      usernameClaim: 'preferred_username',
      groupsClaim: 'groups',
      allowedGroups: [],
    });
    expect(config.auth).not.toHaveProperty('clientSecretFile');
  });
});
