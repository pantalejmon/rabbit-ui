import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from '../src/management/client.dto.js';
import { ManagementClient } from '../src/management/management.client.js';
import { ManagementApiError } from '../src/management/management-api.error.js';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function client(
  fetch: FetchLike,
  extra: Partial<ConstructorParameters<typeof ManagementClient>[0]> = {},
) {
  return new ManagementClient({
    url: 'http://mq:15672',
    auth: { type: 'basic', username: 'ząb', password: 'p:ss' },
    fetch,
    retries: 2,
    ...extra,
  });
}

describe('ManagementClient', () => {
  it('builds URLs, query and auth header', async () => {
    const fetch = vi.fn<FetchLike>(async () => json(200, []));
    await client(fetch).queues('/', { columns: ['name', 'messages'], disableStats: true });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://mq:15672/api/queues/%2F?columns=name%2Cmessages&disable_stats=true');
    const header = (init.headers as Record<string, string>).authorization!;
    expect(Buffer.from(header.replace('Basic ', ''), 'base64').toString('utf8')).toBe('ząb:p:ss');
  });

  it('supports bearer tokens', async () => {
    const fetch = vi.fn<FetchLike>(async () => json(200, {}));
    await client(fetch, { auth: { type: 'bearer', token: 't0k' } }).overview();
    expect((fetch.mock.calls[0]![1].headers as Record<string, string>).authorization).toBe(
      'Bearer t0k',
    );
  });

  it('throws typed errors with broker reason', async () => {
    const fetch = vi.fn<FetchLike>(async () =>
      json(401, { error: 'not_authorised', reason: 'Not monitor user' }),
    );
    const err = await client(fetch)
      .nodes()
      .catch((error: unknown) => error);
    expect(err).toBeInstanceOf(ManagementApiError);
    expect(err).toMatchObject({ kind: 'forbidden', status: 401, brokerReason: 'Not monitor user' });
    expect(fetch).toHaveBeenCalledTimes(1); // not retryable
  });

  it('retries idempotent requests on 5xx, then succeeds', async () => {
    const fetch = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(json(503, {}))
      .mockResolvedValueOnce(json(200, { cluster_name: 'c' }));
    await expect(client(fetch).overview()).resolves.toMatchObject({ cluster_name: 'c' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not retry POST', async () => {
    const fetch = vi.fn<FetchLike>(async () => json(503, {}));
    await expect(client(fetch).request('POST', '/x', { body: {} })).rejects.toMatchObject({
      kind: 'server',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports non-JSON responses (wrong URL, proxy login page)', async () => {
    const fetch = vi.fn<FetchLike>(async () => new Response('<html>login</html>', { status: 200 }));
    await expect(client(fetch).overview()).rejects.toMatchObject({ kind: 'invalid_response' });
  });

  it('times out', async () => {
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) =>
        init.signal!.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        ),
      );
    await expect(client(fetch, { timeoutMs: 20, retries: 0 }).overview()).rejects.toMatchObject({
      kind: 'timeout',
    });
  });

  it('reports federation links of a vhost as not found without the plugin, not as a bad request', async () => {
    // the broker's answer to an unknown path with a vhost segment: 400, empty body
    const fetch = vi.fn<FetchLike>(async () => new Response(null, { status: 400 }));
    const err = await client(fetch)
      .federationLinks('/')
      .catch((error: unknown) => error);
    expect(err).toBeInstanceOf(ManagementApiError);
    expect(err).toMatchObject({ kind: 'not_found', status: 400 });
  });

  it('keeps a bad request with a reason as a bad request', async () => {
    const fetch = vi.fn<FetchLike>(async () => json(400, { error: 'bad_request', reason: 'x' }));
    const err = await client(fetch)
      .federationLinks('/')
      .catch((error: unknown) => error);
    expect(err).toMatchObject({ kind: 'bad_request', brokerReason: 'x' });
  });

  it('lists the bindings between an exchange and a queue', async () => {
    const fetch = vi.fn<FetchLike>(async () => json(200, []));
    await client(fetch).bindingsBetween('/', 'orders', 'queue', 'a/b');
    expect(fetch.mock.calls[0]![0]).toBe('http://mq:15672/api/bindings/%2F/e/orders/q/a%2Fb');
  });

  it('lists the bindings of a queue and of either side of an exchange', async () => {
    const fetch = vi.fn<FetchLike>(async () => json(200, []));
    const managementClient = client(fetch);
    await managementClient.queueBindings('/', 'billing');
    await managementClient.exchangeBindings('/', 'orders', 'source');
    await managementClient.exchangeBindings('/', 'orders', 'destination');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://mq:15672/api/queues/%2F/billing/bindings',
      'http://mq:15672/api/exchanges/%2F/orders/bindings/source',
      'http://mq:15672/api/exchanges/%2F/orders/bindings/destination',
    ]);
  });

  it('collects pages until page_count', async () => {
    const managementClient = client(vi.fn<FetchLike>());
    const pages = [
      { items: [1, 2], page: 1, page_count: 2 },
      { items: [3], page: 2, page_count: 2 },
    ];
    const fetchPage = vi.fn(async (page: number) => pages[page - 1] as never);
    await expect(managementClient.collectPages<number>(fetchPage)).resolves.toEqual([1, 2, 3]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});

describe('deleteBinding', () => {
  it('does not double-encode the properties key returned by the API', async () => {
    const fetch = vi.fn<FetchLike>(async () => new Response(null, { status: 204 }));
    await client(fetch).deleteBinding('/', 'orders', 'queue', 'q 1', 'a.%23');
    expect(fetch.mock.calls[0]![0]).toBe('http://mq:15672/api/bindings/%2F/e/orders/q/q%201/a.%23');
  });
});
