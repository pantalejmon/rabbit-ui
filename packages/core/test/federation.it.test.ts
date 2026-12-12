/**
 * Federation against the fixture broker rabbit-a (`pnpm broker:up`): an upstream in vhost `/`
 * that federates exchange `it.federated` from the same broker's `shop` vhost.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ManagementClient } from '../src/management/management.client.js';
import type { FederationLink } from '../src/management/resources.dto.js';
import { buildTopology } from '../src/topology/build.logic.js';
import { exchangeId } from '../src/topology/model.logic.js';

const url = process.env.RABBIT_UI_IT_URL ?? 'http://localhost:15672';
const admin = new ManagementClient({
  url,
  auth: { type: 'basic', username: 'admin', password: 'admin' },
});
const VHOST = '/';
const UPSTREAM = 'it-upstream';
const POLICY = 'it-federation';
const EXCHANGE = 'it.federated';
/** A link connects within a second or two; a broker under CI load may need longer. */
const LINK_WAIT_MS = 20_000;
const POLL_MS = 500;

async function linkUntil(
  done: (link: FederationLink | undefined) => boolean,
): Promise<FederationLink | undefined> {
  const deadline = Date.now() + LINK_WAIT_MS;
  for (;;) {
    const link = (await admin.federationLinks(VHOST)).find((link) => link.upstream === UPSTREAM);
    if (done(link) || Date.now() > deadline) {
      return link;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

beforeAll(async () => {
  await admin.createExchange('shop', EXCHANGE, { type: 'topic', durable: true });
  await admin.createExchange(VHOST, EXCHANGE, { type: 'topic', durable: true });
  // the broker connects to itself: inside its container that is localhost
  await admin.setParameter('federation-upstream', VHOST, UPSTREAM, {
    uri: 'amqp://admin:admin@localhost:5672/shop',
    expires: 60_000,
  });
  await admin.setPolicy(VHOST, POLICY, {
    pattern: `^${EXCHANGE.replace('.', '\\.')}$`,
    'apply-to': 'exchanges',
    priority: 0,
    definition: { 'federation-upstream': UPSTREAM },
  });
});

afterAll(async () => {
  await admin.deletePolicy(VHOST, POLICY).catch(() => undefined);
  await admin.deleteParameter('federation-upstream', VHOST, UPSTREAM).catch(() => undefined);
  await admin.deleteExchange(VHOST, EXCHANGE).catch(() => undefined);
  await admin.deleteExchange('shop', EXCHANGE).catch(() => undefined);
});

describe('federation links', () => {
  it(
    'lists the link a policy starts, without the upstream password',
    async () => {
      const link = await linkUntil((link) => link?.status === 'running');
      expect(link).toMatchObject({
        type: 'exchange',
        exchange: EXCHANGE,
        upstream_exchange: EXCHANGE,
        status: 'running',
      });
      expect(link?.uri).not.toContain('admin:admin');
    },
    LINK_WAIT_MS + 5000,
  );

  it(
    'draws the link on the graph from the upstream vhost to the local exchange',
    async () => {
      await linkUntil((link) => link?.status === 'running');
      const [exchanges, queues, bindings, federationLinks] = await Promise.all([
        admin.exchanges(VHOST),
        admin.queues(VHOST),
        admin.bindings(VHOST),
        admin.federationLinks(VHOST),
      ]);
      const graph = buildTopology({ vhost: VHOST, exchanges, queues, bindings, federationLinks });
      const edge = graph.edges.find(
        (edge) => edge.kind === 'federation' && edge.federation?.upstream === UPSTREAM,
      );
      expect(edge?.target).toBe(exchangeId(VHOST, EXCHANGE));
      expect(graph.nodes.find((node) => node.id === edge?.source)?.remote).toMatchObject({
        vhost: 'shop',
        object: 'exchange',
        via: 'federation',
      });
    },
    LINK_WAIT_MS + 5000,
  );

  it(
    'restarts a link by vhost, id and node',
    async () => {
      const link = await linkUntil((link) => link?.status === 'running');
      await expect(
        admin.restartFederationLink(VHOST, link!.id, link!.node),
      ).resolves.toBeUndefined();
      expect(await linkUntil((link) => link?.status === 'running')).toMatchObject({
        status: 'running',
      });
    },
    2 * LINK_WAIT_MS + 5000,
  );
});
