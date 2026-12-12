import { readFileSync } from 'node:fs';
import { Agent, fetch as undiciFetch, type Dispatcher } from 'undici';

/** Where a pod finds its service account (mounted by Kubernetes). */
const SERVICE_ACCOUNT_DIR = '/var/run/secrets/kubernetes.io/serviceaccount';
const REQUEST_TIMEOUT_MS = 10_000;

export interface KubeApiOptions {
  /** API server URL; in a pod, built from `KUBERNETES_SERVICE_HOST` / `_PORT` when unset. */
  url?: string | undefined;
  /** Bearer token file – read on every request, since projected tokens rotate. */
  tokenFile?: string | undefined;
  /** CA bundle of the API server. */
  caFile?: string | undefined;
}

/** A failed Kubernetes API call, with the HTTP status (0 when the server was not reached). */
export class KubeApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * The few read-only Kubernetes API calls rabbit-ui makes (docs/kubernetes.md#discovery). Inside
 * a pod it uses the service account; with `url` and no token it also works through
 * `kubectl proxy`.
 */
export class KubeApi {
  private readonly url: string;
  private readonly tokenFile: string | undefined;
  private readonly dispatcher: Dispatcher | undefined;

  constructor(options: KubeApiOptions, env: NodeJS.ProcessEnv = process.env) {
    const inPod = env.KUBERNETES_SERVICE_HOST !== undefined;
    const url = options.url ?? (inPod ? inClusterUrl(env) : undefined);
    if (!url) {
      throw new KubeApiError(
        0,
        'Not running in Kubernetes: set kubernetes.discovery.apiUrl to reach the API server',
      );
    }
    this.url = url.replace(/\/$/, '');
    this.tokenFile =
      options.tokenFile ?? (inPod && !options.url ? `${SERVICE_ACCOUNT_DIR}/token` : undefined);
    const caFile =
      options.caFile ?? (inPod && !options.url ? `${SERVICE_ACCOUNT_DIR}/ca.crt` : undefined);
    this.dispatcher = caFile ? new Agent({ connect: { ca: readFileSync(caFile) } }) : undefined;
  }

  /** GET an API path; resources come back as parsed JSON. */
  async get<TResult>(path: string): Promise<TResult> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (this.tokenFile) {
      headers.authorization = `Bearer ${readFileSync(this.tokenFile, 'utf8').trim()}`;
    }
    let res;
    try {
      res = await undiciFetch(`${this.url}${path}`, {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...(this.dispatcher && { dispatcher: this.dispatcher }),
      });
    } catch (error) {
      throw new KubeApiError(0, `Kubernetes API not reachable: ${(error as Error).message}`);
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => undefined)) as { message?: string } | undefined;
      throw new KubeApiError(res.status, body?.message ?? `HTTP ${res.status}`);
    }
    return (await res.json()) as TResult;
  }
}

function inClusterUrl(env: NodeJS.ProcessEnv): string {
  const host = env.KUBERNETES_SERVICE_HOST!;
  const port = env.KUBERNETES_SERVICE_PORT ?? '443';
  return `https://${host.includes(':') ? `[${host}]` : host}:${port}`;
}
