import type {
  ApiProblem,
  AppMeta,
  Capabilities,
  ConnectionInput,
  ConnectionSummary,
  Node,
  Exchange,
  Overview,
  Queue,
  ShovelCheckRequest,
  ShovelCheckResult,
  ShovelListResponse,
  ShovelValue,
  Topology,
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
  queue: (id: string, vhost: string, name: string) =>
    request<QueueDetail>(
      'GET',
      `${c(id)}/queue?vhost=${encodeURIComponent(vhost)}&name=${encodeURIComponent(name)}`,
    ),
  queues: (id: string, vhost: string) =>
    request<Queue[]>('GET', `${c(id)}/queues?vhost=${encodeURIComponent(vhost)}`),
  exchanges: (id: string, vhost: string) =>
    request<Exchange[]>('GET', `${c(id)}/exchanges?vhost=${encodeURIComponent(vhost)}`),
  shovels: (id: string) => request<ShovelListResponse>('GET', `${c(id)}/shovels`),
  saveShovel: (id: string, vhost: string, name: string, value: ShovelValue) =>
    request<{ ok: true; created: boolean }>(
      'PUT',
      `${c(id)}/shovels/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`,
      { value },
    ),
  deleteShovel: (id: string, vhost: string, name: string) =>
    request<void>(
      'DELETE',
      `${c(id)}/shovels/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`,
    ),
  restartShovel: (id: string, vhost: string, name: string) =>
    request<void>(
      'POST',
      `${c(id)}/shovels/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}/restart`,
    ),
  checkShovel: (id: string, req: ShovelCheckRequest) =>
    request<ShovelCheckResult>('POST', `${c(id)}/shovels/check`, req),
  topology: (id: string, vhost: string) =>
    request<Topology>('GET', `${c(id)}/topology?vhost=${encodeURIComponent(vhost)}`),
};

export function problemOf(e: unknown): ApiProblem {
  if (e instanceof ApiError) return e.problem;
  return { error: 'internal', message: e instanceof Error ? e.message : String(e) };
}

export interface ConsumerDetail {
  consumer_tag: string;
  prefetch_count: number;
  ack_required: boolean;
  channel_details?: { connection_name?: string; peer_host?: string };
}

export type QueueDetail = Queue & { consumer_details?: ConsumerDetail[] };
