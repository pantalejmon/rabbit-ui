#!/usr/bin/env node
// Creates the parts of the fixture topology that cannot be imported at boot
// (dynamic shovels are validated against a running broker, operator policies
// are not part of boot-time definitions import) and publishes
// a few sample messages. Idempotent.
import { readFile } from 'node:fs/promises';

const base = process.env.RABBIT_A_URL ?? 'http://localhost:15672';
const auth = 'Basic ' + Buffer.from('admin:admin').toString('base64');
// A broker that accepts connections but never answers must not stall the seed (and CI) for hours.
const REQUEST_TIMEOUT_MS = 10_000;

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: auth, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  }
  return res.status === 204 ? null : res.json().catch(() => null);
}

// Right after boot /api/nodes lacks `enabled_plugins` for a few seconds (node
// stats are not emitted yet). Wait so tests see a fully started broker.
for (let i = 0; ; i++) {
  const nodes = await call('GET', '/api/nodes').catch(() => []);
  if (nodes.length > 0 && nodes.every((n) => Array.isArray(n.enabled_plugins))) {
    break;
  }
  if (i > 120) {
    throw new Error('broker did not report node stats within 60 s');
  }
  await new Promise((r) => setTimeout(r, 500));
}

const shovels = JSON.parse(await readFile(new URL('./rabbitmq/shovels.a.json', import.meta.url)));
for (const s of shovels) {
  await call(
    'PUT',
    `/api/parameters/shovel/${encodeURIComponent(s.vhost)}/${encodeURIComponent(s.name)}`,
    {
      value: s.value,
    },
  );
  console.log(`shovel ${s.vhost}/${s.name}`);
}

await call('PUT', '/api/operator-policies/shop/notifications-cap', {
  pattern: '^notifications\\.',
  'apply-to': 'queues',
  priority: 0,
  definition: { 'max-length': 100000 },
});
console.log('operator policy shop/notifications-cap');

const samples = [
  ['orders', 'order.created', { id: 1001, total: 129.9, currency: 'PLN' }],
  ['orders', 'order.eu.shipped', { id: 1000, carrier: 'DHL' }],
  ['orders', 'order.cancelled', { id: 999 }], // unroutable -> alternate exchange
  ['payments', 'payment.incoming', { id: 'p-1', amount: 129.9 }],
  ['notifications', '', { to: 'jan@example.com', template: 'welcome' }],
];
for (const [exchange, routingKey, payload] of samples) {
  await call('POST', `/api/exchanges/shop/${exchange}/publish`, {
    properties: { content_type: 'application/json', delivery_mode: 2 },
    routing_key: routingKey,
    payload: JSON.stringify(payload),
    payload_encoding: 'string',
  });
}
console.log(`published ${samples.length} sample messages`);
