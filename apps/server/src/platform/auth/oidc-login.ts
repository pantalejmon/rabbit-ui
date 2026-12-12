import { randomBytes } from 'node:crypto';
import {
  allowInsecureRequests,
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  discovery,
  randomNonce,
  randomPKCECodeVerifier,
  randomState,
  type Configuration,
} from 'openid-client';
import type { OidcFailure } from '@rabbit-ui/core/platform/auth-contract';
import type { OidcConfig } from '../config/auth-config.js';
import type { Principal } from './session-store.js';

export const OIDC_CALLBACK_PATH = '/api/auth/oidc/callback';

/** A sign-in must come back from the provider within this time. */
export const FLOW_TTL_MS = 10 * 60_000;
/** Sign-ins started but not finished, at most – the oldest are dropped first. */
const MAX_PENDING_FLOWS = 1000;
const DISCOVERY_TIMEOUT_SECONDS = 10;
const FLOW_ID_BYTES = 32;
const MAX_RETURN_TO_LENGTH = 2048;

interface Flow {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  createdAt: number;
}

export type OidcResult =
  | { ok: true; principal: Principal; returnTo: string }
  | { ok: false; failure: OidcFailure; detail: string };

/** Only a path on this server – never another site (an open redirect) or `//host`. */
export function safeReturnTo(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length > MAX_RETURN_TO_LENGTH ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    return '/';
  }
  return value;
}

function stringClaim(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** Group claims arrive as an array, or from some providers as one string. */
function groupsOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((group): group is string => typeof group === 'string');
  }
  return typeof value === 'string' ? [value] : [];
}

/**
 * Sign-in with an OpenID Connect provider: authorization code flow with PKCE, state and nonce.
 * The provider's metadata is discovered on the first sign-in, so a provider that is down while
 * rabbit-ui starts does not stop it.
 */
export class OidcLogin {
  /** Keyed by a random id kept in a cookie, so a callback only completes in the browser that started it. */
  private readonly flows = new Map<string, Flow>();
  private discovered: Promise<Configuration> | undefined;

  constructor(
    private readonly config: OidcConfig,
    private readonly now: () => number = Date.now,
  ) {}

  get redirectUri(): string {
    return `${this.config.publicUrl}${OIDC_CALLBACK_PATH}`;
  }

  async start(returnTo: unknown): Promise<{ flowId: string; url: URL }> {
    const client = await this.client();
    const flow: Flow = {
      state: randomState(),
      nonce: randomNonce(),
      verifier: randomPKCECodeVerifier(),
      returnTo: safeReturnTo(returnTo),
      createdAt: this.now(),
    };
    const url = buildAuthorizationUrl(client, {
      redirect_uri: this.redirectUri,
      scope: this.config.scopes.join(' '),
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: await calculatePKCECodeChallenge(flow.verifier),
      code_challenge_method: 'S256',
    });
    const flowId = randomBytes(FLOW_ID_BYTES).toString('base64url');
    this.remember(flowId, flow);
    return { flowId, url };
  }

  /** Completes a sign-in from the provider's redirect; `search` is its query string. */
  async finish(flowId: string | undefined, search: string): Promise<OidcResult> {
    const flow = flowId === undefined ? undefined : this.take(flowId);
    if (!flow) {
      return { ok: false, failure: 'expired', detail: 'no pending sign-in for this browser' };
    }
    let claims: Record<string, unknown> | undefined;
    try {
      const tokens = await authorizationCodeGrant(
        await this.client(),
        new URL(`${this.redirectUri}${search}`),
        {
          pkceCodeVerifier: flow.verifier,
          expectedState: flow.state,
          expectedNonce: flow.nonce,
          idTokenExpected: true,
        },
      );
      claims = tokens.claims();
    } catch (error) {
      const denied = (error as { error?: unknown }).error === 'access_denied';
      return { ok: false, failure: denied ? 'denied' : 'failed', detail: (error as Error).message };
    }
    return this.principalOf(claims ?? {}, flow.returnTo);
  }

  private principalOf(claims: Record<string, unknown>, returnTo: string): OidcResult {
    const name =
      stringClaim(claims[this.config.usernameClaim]) ??
      stringClaim(claims.email) ??
      stringClaim(claims.sub);
    if (!name) {
      return { ok: false, failure: 'failed', detail: 'the ID token names no user' };
    }
    const allowed = this.config.allowedGroups;
    const groups = groupsOf(claims[this.config.groupsClaim]);
    if (allowed.length > 0 && !groups.some((group) => allowed.includes(group))) {
      return { ok: false, failure: 'denied', detail: `${name} is in none of the allowed groups` };
    }
    return { ok: true, principal: { name, groups }, returnTo };
  }

  private client(): Promise<Configuration> {
    this.discovered ??= discovery(
      new URL(this.config.issuer),
      this.config.clientId,
      this.config.clientSecret,
      undefined,
      {
        execute: this.config.allowHttp ? [allowInsecureRequests] : [],
        timeout: DISCOVERY_TIMEOUT_SECONDS,
      },
    ).catch((error: unknown) => {
      this.discovered = undefined; // try again on the next sign-in
      throw error;
    });
    return this.discovered;
  }

  private remember(flowId: string, flow: Flow): void {
    for (const [id, flow] of this.flows) {
      if (this.now() - flow.createdAt > FLOW_TTL_MS || this.flows.size >= MAX_PENDING_FLOWS) {
        this.flows.delete(id);
      } else {
        break; // insertion order is age order: the rest are younger
      }
    }
    this.flows.set(flowId, flow);
  }

  private take(flowId: string): Flow | undefined {
    const flow = this.flows.get(flowId);
    this.flows.delete(flowId);
    return flow && this.now() - flow.createdAt <= FLOW_TTL_MS ? flow : undefined;
  }
}
