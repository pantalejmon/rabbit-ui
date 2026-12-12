import { apiPath, normaliseManagementUrl, queryString } from './encoding.js';
import {
  ManagementApiError,
  classifyHttpError,
  classifyTransportError,
  isManagementApiError,
} from './errors.js';
import type {
  Arguments,
  Binding,
  Channel,
  Connection,
  ChannelDetail,
  Consumer,
  Definitions,
  Exchange,
  FederationLink,
  GetBody,
  GotMessage,
  Node,
  Overview,
  Page,
  Permission,
  Policy,
  PublishBody,
  Queue,
  RuntimeParameter,
  ShovelStatus,
  Vhost,
  WhoAmI,
} from './resources.js';

export type ManagementAuth =
  | { type: 'basic'; username: string; password: string }
  /** OAuth 2 access token for brokers using `rabbitmq_auth_backend_oauth2`. */
  | { type: 'bearer'; token: string }
  | { type: 'none' };

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface ManagementClientOptions {
  /** e.g. `http://localhost:15672` – `/api` is appended when missing. */
  url: string;
  auth: ManagementAuth;
  /** Per-request timeout. Default 15 s. */
  timeoutMs?: number;
  /** Retries for idempotent requests on network/timeout/5xx errors. Default 2. */
  retries?: number;
  /** Inject a fetch implementation (custom TLS agent, tests). Defaults to global fetch. */
  fetch?: FetchLike;
  /** Extra headers sent with every request. */
  headers?: Record<string, string>;
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | readonly string[] | undefined>;
  body?: unknown;
  signal?: AbortSignal;
  /** Overrides the client default. */
  timeoutMs?: number;
}

/** Options shared by list endpoints that support stats/columns reduction. */
export interface ListOptions {
  /** Only return these fields – greatly reduces payload on large brokers. */
  columns?: readonly string[];
  /** Skip message/rate statistics (topology-only requests). */
  disableStats?: boolean;
  signal?: AbortSignal;
}

export interface PageOptions extends ListOptions {
  page: number;
  pageSize?: number;
  /** Server-side name filter. */
  name?: string;
  useRegex?: boolean;
}

const IDEMPOTENT = new Set(['GET', 'HEAD', 'PUT', 'DELETE']);
/** The default exchange (empty name) in API paths. */
const DEFAULT_EXCHANGE_PATH = 'amq.default';

/**
 * Typed client for the RabbitMQ Management HTTP API – the same API the stock
 * management UI and `rabbitmqadmin` use. Runtime-agnostic: works in Node and
 * browsers, provided `fetch` exists.
 */
export class ManagementClient {
  readonly baseUrl: string;
  private readonly auth: ManagementAuth;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly fetchImpl: FetchLike;
  private readonly headers: Record<string, string>;

  constructor(options: ManagementClientOptions) {
    this.baseUrl = normaliseManagementUrl(options.url);
    this.auth = options.auth;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.retries = options.retries ?? 2;
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.headers = options.headers ?? {};
  }

  // ---------------------------------------------------------------- transport

  /**
   * Performs a request against `path` (relative to `/api`, already encoded –
   * build it with `apiPath`). Throws `ManagementApiError` on any failure.
   */
  async request<TResult>(
    method: string,
    path: string,
    options: RequestOptions = {},
  ): Promise<TResult> {
    const attempts = IDEMPOTENT.has(method) ? this.retries + 1 : 1;
    let lastError: ManagementApiError | undefined;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        await delay(200 * 2 ** (attempt - 1), options.signal);
      }
      try {
        return await this.requestOnce<TResult>(method, path, options);
      } catch (error) {
        if (!isManagementApiError(error) || !error.retryable || options.signal?.aborted) {
          throw error;
        }
        lastError = error;
      }
    }
    throw lastError!;
  }

  private async requestOnce<TResult>(
    method: string,
    path: string,
    options: RequestOptions,
  ): Promise<TResult> {
    const url = this.baseUrl + path + queryString(options.query ?? {});
    const timeout = AbortSignal.timeout(options.timeoutMs ?? this.timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const headers: Record<string, string> = {
      // Some endpoints (e.g. queue purge) answer 406 to a strict JSON Accept header.
      accept: 'application/json, */*;q=0.1',
      ...this.headers,
      ...authHeaders(this.auth),
    };
    let body: string | undefined;
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    let res: Response;
    try {
      res = await this.fetchImpl(url, { method, headers, body, signal });
    } catch (error) {
      if (timeout.aborted && !options.signal?.aborted) {
        throw new ManagementApiError({
          kind: 'timeout',
          message: `No response from ${this.baseUrl} within ${options.timeoutMs ?? this.timeoutMs} ms`,
          method,
          path,
          cause: error,
        });
      }
      if (options.signal?.aborted) {
        throw error;
      }
      throw classifyTransportError(error, { method, path, baseUrl: this.baseUrl });
    }

    const text = await res.text();
    if (!res.ok) {
      const parsed = tryParseJson(text) as { error?: string; reason?: string } | undefined;
      const { kind, message } = classifyHttpError(res.status, parsed);
      throw new ManagementApiError({
        kind,
        message,
        status: res.status,
        brokerError: parsed?.error,
        brokerReason: parsed?.reason,
        method,
        path,
      });
    }
    if (res.status === 204 || text.length === 0) {
      return undefined as TResult;
    }
    const json = tryParseJson(text);
    if (json === undefined) {
      throw new ManagementApiError({
        kind: 'invalid_response',
        message: `Response from ${this.baseUrl}${path} is not JSON – is this really the RabbitMQ management API?`,
        status: res.status,
        method,
        path,
      });
    }
    return json as TResult;
  }

  private get<TResult>(path: string, query?: RequestOptions['query'], signal?: AbortSignal) {
    return this.request<TResult>('GET', path, { query, ...(signal ? { signal } : {}) });
  }

  private listQuery(options: ListOptions = {}): RequestOptions['query'] {
    return { columns: options.columns, disable_stats: options.disableStats || undefined };
  }

  private pageQuery(pageOptions: PageOptions): RequestOptions['query'] {
    return {
      ...this.listQuery(pageOptions),
      page: pageOptions.page,
      page_size: pageOptions.pageSize ?? 100,
      name: pageOptions.name,
      use_regex: pageOptions.useRegex || undefined,
    };
  }

  /** `/x` or `/x/{vhost}` depending on whether a vhost is given. */
  private scoped(resource: string, vhost?: string) {
    return vhost === undefined ? `/${resource}` : `/${resource}` + apiPath`/${vhost}`;
  }

  // ------------------------------------------------------------------ cluster

  overview(signal?: AbortSignal) {
    return this.get<Overview>('/overview', undefined, signal);
  }

  /** Requires the `monitoring` tag (or `administrator`). */
  nodes(signal?: AbortSignal) {
    return this.get<Node[]>('/nodes', undefined, signal);
  }

  whoami(signal?: AbortSignal) {
    return this.get<WhoAmI>('/whoami', undefined, signal);
  }

  vhosts(options?: ListOptions) {
    return this.get<Vhost[]>('/vhosts', this.listQuery(options), options?.signal);
  }

  // ----------------------------------------------------------------- topology

  exchanges(vhost?: string, options?: ListOptions) {
    return this.get<Exchange[]>(
      this.scoped('exchanges', vhost),
      this.listQuery(options),
      options?.signal,
    );
  }

  exchangesPage(vhost: string | undefined, pageOptions: PageOptions) {
    return this.get<Page<Exchange>>(
      this.scoped('exchanges', vhost),
      this.pageQuery(pageOptions),
      pageOptions.signal,
    );
  }

  exchange(vhost: string, name: string, signal?: AbortSignal) {
    return this.get<Exchange>(apiPath`/exchanges/${vhost}/${name}`, undefined, signal);
  }

  queues(vhost?: string, options?: ListOptions) {
    return this.get<Queue[]>(
      this.scoped('queues', vhost),
      this.listQuery(options),
      options?.signal,
    );
  }

  queuesPage(vhost: string | undefined, pageOptions: PageOptions) {
    return this.get<Page<Queue>>(
      this.scoped('queues', vhost),
      this.pageQuery(pageOptions),
      pageOptions.signal,
    );
  }

  queue(vhost: string, name: string, signal?: AbortSignal) {
    return this.get<Queue>(apiPath`/queues/${vhost}/${name}`, undefined, signal);
  }

  bindings(vhost?: string, signal?: AbortSignal) {
    return this.get<Binding[]>(this.scoped('bindings', vhost), undefined, signal);
  }

  consumers(vhost?: string, signal?: AbortSignal) {
    return this.get<Consumer[]>(this.scoped('consumers', vhost), undefined, signal);
  }

  connections(vhost?: string, options?: ListOptions) {
    const path = vhost === undefined ? '/connections' : apiPath`/vhosts/${vhost}/connections`;
    return this.get<Connection[]>(path, this.listQuery(options), options?.signal);
  }

  channels(vhost?: string, options?: ListOptions) {
    const path = vhost === undefined ? '/channels' : apiPath`/vhosts/${vhost}/channels`;
    return this.get<Channel[]>(path, this.listQuery(options), options?.signal);
  }

  channel(name: string, signal?: AbortSignal) {
    return this.get<ChannelDetail>(apiPath`/channels/${name}`, undefined, signal);
  }

  // ----------------------------------------------------- policies & parameters

  policies(vhost?: string, signal?: AbortSignal) {
    return this.get<Policy[]>(this.scoped('policies', vhost), undefined, signal);
  }

  operatorPolicies(vhost?: string, signal?: AbortSignal) {
    return this.get<Policy[]>(this.scoped('operator-policies', vhost), undefined, signal);
  }

  /** Runtime parameters of one component (`shovel`, `federation-upstream`, …). Requires `policymaker`. */
  parameters<TValue = unknown>(component: string, vhost?: string, signal?: AbortSignal) {
    const path =
      vhost === undefined
        ? apiPath`/parameters/${component}`
        : apiPath`/parameters/${component}/${vhost}`;
    return this.get<RuntimeParameter<TValue>[]>(path, undefined, signal);
  }

  /** Runtime parameters of every component and vhost. Requires `policymaker`. */
  allParameters(signal?: AbortSignal) {
    return this.get<RuntimeParameter[]>('/parameters', undefined, signal);
  }

  /** Requires `rabbitmq_shovel_management` and the `monitoring` tag. */
  shovels(vhost?: string, signal?: AbortSignal) {
    return this.get<ShovelStatus[]>(this.scoped('shovels', vhost), undefined, signal);
  }

  /** Creates or replaces a runtime parameter (e.g. a dynamic shovel). Requires `policymaker`. */
  setParameter(component: string, vhost: string, name: string, value: unknown) {
    return this.request<void>('PUT', apiPath`/parameters/${component}/${vhost}/${name}`, {
      body: { value },
    });
  }

  deleteParameter(component: string, vhost: string, name: string) {
    return this.request<void>('DELETE', apiPath`/parameters/${component}/${vhost}/${name}`);
  }

  parameter<TValue = unknown>(
    component: string,
    vhost: string,
    name: string,
    signal?: AbortSignal,
  ) {
    return this.get<RuntimeParameter<TValue>>(
      apiPath`/parameters/${component}/${vhost}/${name}`,
      undefined,
      signal,
    );
  }

  /** Requires `rabbitmq_federation_management` and the `monitoring` tag. */
  federationLinks(vhost?: string, signal?: AbortSignal) {
    return this.get<FederationLink[]>(
      this.scoped('federation-links', vhost),
      undefined,
      signal,
    ).catch((error: unknown) => {
      throw missingRouteAsNotFound(error);
    });
  }

  /** Restarts one federation link; `id` and `node` come from its `federationLinks` entry. */
  restartFederationLink(vhost: string, id: string, node: string) {
    return this.request<void>(
      'DELETE',
      apiPath`/federation-links/vhost/${vhost}/${id}/${node}/restart`,
    );
  }

  /** Restarts a dynamic shovel (`rabbitmq_shovel_management`). */
  restartShovel(vhost: string, name: string) {
    return this.request<void>('DELETE', apiPath`/shovels/vhost/${vhost}/${name}/restart`);
  }

  vhost(name: string, signal?: AbortSignal) {
    return this.get<Vhost>(apiPath`/vhosts/${name}`, undefined, signal);
  }

  // ------------------------------------------------------------------ writes

  createExchange(
    vhost: string,
    name: string,
    def: {
      type: string;
      durable?: boolean;
      auto_delete?: boolean;
      internal?: boolean;
      arguments?: Arguments;
    },
  ) {
    return this.request<void>('PUT', apiPath`/exchanges/${vhost}/${name}`, { body: def });
  }

  deleteExchange(vhost: string, name: string, opts: { ifUnused?: boolean } = {}) {
    return this.request<void>('DELETE', apiPath`/exchanges/${vhost}/${name}`, {
      query: { 'if-unused': opts.ifUnused || undefined },
    });
  }

  createQueue(
    vhost: string,
    name: string,
    def: { durable?: boolean; auto_delete?: boolean; arguments?: Arguments },
  ) {
    return this.request<void>('PUT', apiPath`/queues/${vhost}/${name}`, { body: def });
  }

  deleteQueue(vhost: string, name: string, opts: { ifEmpty?: boolean; ifUnused?: boolean } = {}) {
    return this.request<void>('DELETE', apiPath`/queues/${vhost}/${name}`, {
      query: { 'if-empty': opts.ifEmpty || undefined, 'if-unused': opts.ifUnused || undefined },
    });
  }

  /**
   * Publishes one message. The default exchange has no name in the API path –
   * RabbitMQ addresses it as `amq.default`.
   */
  publish(vhost: string, exchange: string, body: PublishBody) {
    return this.request<{ routed: boolean }>(
      'POST',
      apiPath`/exchanges/${vhost}/${exchange || DEFAULT_EXCHANGE_PATH}/publish`,
      { body },
    );
  }

  /** Fetches messages with `basic.get`. Every mode has side effects – see docs/messages.md. */
  getMessages(vhost: string, queue: string, body: GetBody) {
    return this.request<GotMessage[]>('POST', apiPath`/queues/${vhost}/${queue}/get`, { body });
  }

  purgeQueue(vhost: string, name: string) {
    return this.request<void>('DELETE', apiPath`/queues/${vhost}/${name}/contents`);
  }

  /** The bindings to queue `name`, the default exchange's included. */
  queueBindings(vhost: string, name: string) {
    return this.get<Binding[]>(apiPath`/queues/${vhost}/${name}/bindings`);
  }

  /** Exchange `name`'s bindings: to queues and exchanges (`source`) or from exchanges. */
  exchangeBindings(vhost: string, name: string, side: 'source' | 'destination') {
    return this.get<Binding[]>(apiPath`/exchanges/${vhost}/${name}/bindings/${side}`);
  }

  /** The bindings from exchange `source` to one queue or exchange. */
  bindingsBetween(
    vhost: string,
    source: string,
    destinationType: 'queue' | 'exchange',
    destination: string,
  ) {
    const destinationLetter = destinationType === 'queue' ? 'q' : 'e';
    return this.get<Binding[]>(
      apiPath`/bindings/${vhost}/e/${source}/${destinationLetter}/${destination}`,
    );
  }

  createBinding(
    vhost: string,
    source: string,
    destinationType: 'queue' | 'exchange',
    destination: string,
    def: { routing_key?: string; arguments?: Arguments },
  ) {
    const destinationLetter = destinationType === 'queue' ? 'q' : 'e';
    return this.request<void>(
      'POST',
      apiPath`/bindings/${vhost}/e/${source}/${destinationLetter}/${destination}`,
      {
        body: def,
      },
    );
  }

  /**
   * `propertiesKey` comes from the binding listing (`properties_key`). The API
   * returns it already URL-encoded (`a.%23`), so it is decoded before encoding.
   */
  deleteBinding(
    vhost: string,
    source: string,
    destinationType: 'queue' | 'exchange',
    destination: string,
    propertiesKey: string,
  ) {
    const destinationLetter = destinationType === 'queue' ? 'q' : 'e';
    let key = propertiesKey;
    try {
      key = decodeURIComponent(propertiesKey);
    } catch {
      /* not encoded */
    }
    return this.request<void>(
      'DELETE',
      apiPath`/bindings/${vhost}/e/${source}/${destinationLetter}/${destination}/${key}`,
    );
  }

  setPolicy(vhost: string, name: string, def: Omit<Policy, 'name' | 'vhost'>, operator = false) {
    const path = operator
      ? apiPath`/operator-policies/${vhost}/${name}`
      : apiPath`/policies/${vhost}/${name}`;
    return this.request<void>('PUT', path, { body: def });
  }

  deletePolicy(vhost: string, name: string, operator = false) {
    const path = operator
      ? apiPath`/operator-policies/${vhost}/${name}`
      : apiPath`/policies/${vhost}/${name}`;
    return this.request<void>('DELETE', path);
  }

  /** Imports definitions. Cluster-wide import requires `administrator`. */
  importDefinitions(defs: Definitions, vhost?: string) {
    return this.request<void>('POST', this.scoped('definitions', vhost), {
      body: defs,
      timeoutMs: 120_000,
    });
  }

  /** Requires `administrator`. */
  permissionsOf(user: string, signal?: AbortSignal) {
    return this.get<Permission[]>(apiPath`/users/${user}/permissions`, undefined, signal);
  }

  /** Cluster-wide export requires `administrator`. */
  definitions(vhost?: string, signal?: AbortSignal) {
    return this.get<Definitions>(this.scoped('definitions', vhost), undefined, signal);
  }

  // ------------------------------------------------------------------ helpers

  /**
   * Fetches all pages of a paged list endpoint. Use on brokers with many
   * objects instead of the unpaged variant to keep individual responses small.
   */
  async collectPages<TItem>(
    fetchPage: (page: number) => Promise<Page<TItem>>,
    maxPages = 1000,
  ): Promise<TItem[]> {
    const items: TItem[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const res = await fetchPage(page);
      items.push(...res.items);
      if (page >= res.page_count) {
        break;
      }
    }
    return items;
  }
}

function tryParseJson(text: string): unknown {
  if (!text) {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The `authorization` header for `auth` – shared with the Prometheus server client. */
export function authHeaders(auth: ManagementAuth): Record<string, string> {
  switch (auth.type) {
    case 'basic':
      return { authorization: 'Basic ' + base64(`${auth.username}:${auth.password}`) };
    case 'bearer':
      return { authorization: `Bearer ${auth.token}` };
    case 'none':
      return {};
  }
}

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const byte of bytes) {
    bin += String.fromCharCode(byte);
  }
  return btoa(bin);
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timeout);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/**
 * Without the plugin that serves it, a path with a vhost segment (`/federation-links/%2F`) is
 * answered 400 with an empty body, not 404 (3.12 to 4.x, docs/compatibility.md).
 */
function missingRouteAsNotFound(error: unknown): unknown {
  if (
    isManagementApiError(error) &&
    error.kind === 'bad_request' &&
    error.brokerError === undefined &&
    error.brokerReason === undefined
  ) {
    return new ManagementApiError({
      kind: 'not_found',
      message: 'Not available – the plugin serving this endpoint is not enabled',
      status: error.status,
      method: error.method,
      path: error.path,
      cause: error,
    });
  }
  return error;
}
