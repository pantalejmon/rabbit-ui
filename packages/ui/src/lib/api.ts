import type {
  ApiProblem,
  AppMeta,
  Capabilities,
  ConnectionInput,
  ConnectionSummary,
  Node,
  Overview,
  TestConnectionResult,
  Vhost,
} from '@rabbit-ui/core';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: ApiProblem,
  ) {
    super(problem.message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { error: 'network', message: 'rabbit-ui server is not reachable' });
  }
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => undefined)) as unknown;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      (json as ApiProblem | undefined) ?? { error: 'internal', message: `HTTP ${res.status}` },
    );
  }
  return json as T;
}

const c = (id: string) => `/api/connections/${encodeURIComponent(id)}`;

export const api = {
  meta: () => request<AppMeta>('GET', '/api/meta'),
  connections: () => request<ConnectionSummary[]>('GET', '/api/connections'),
  createConnection: (input: ConnectionInput) =>
    request<ConnectionSummary>('POST', '/api/connections', input),
  updateConnection: (id: string, input: ConnectionInput) =>
    request<ConnectionSummary>('PUT', c(id), input),
  deleteConnection: (id: string) => request<void>('DELETE', c(id)),
  testConnection: (input: ConnectionInput) =>
    request<TestConnectionResult>('POST', '/api/connections/test', input),
  capabilities: (id: string, refresh = false) =>
    request<Capabilities>('GET', `${c(id)}/capabilities${refresh ? '?refresh=1' : ''}`),
  overview: (id: string) => request<Overview>('GET', `${c(id)}/overview`),
  nodes: (id: string) => request<Node[]>('GET', `${c(id)}/nodes`),
  vhosts: (id: string) => request<Vhost[]>('GET', `${c(id)}/vhosts`),
};

export function problemOf(e: unknown): ApiProblem {
  if (e instanceof ApiError) return e.problem;
  return { error: 'internal', message: e instanceof Error ? e.message : String(e) };
}
