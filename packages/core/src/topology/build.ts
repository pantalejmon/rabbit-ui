import type {
  Arguments,
  Binding,
  Exchange,
  FederationLink,
  Policy,
  Queue,
} from '../management/resources.js';
import {
  exchangeId,
  queueId,
  type SettingOrigin,
  type Topology,
  type TopologyEdge,
  type TopologyNode,
  type TopologyWarning,
} from './model.js';
import { matchPolicy, mergePolicyDefinitions } from '../policies/matching.js';
import { addFederationLinks } from './federation-edges.js';
import { addShovels } from './shovel-edges.js';
import type { ShovelRow } from '../shovels/list.js';

export interface TopologyInput {
  /** Restrict to one vhost; `undefined` keeps everything given. */
  vhost?: string | undefined;
  exchanges: readonly Exchange[];
  queues: readonly Queue[];
  bindings: readonly Binding[];
  /** Needed to resolve exchange policies and as a fallback for queues. */
  policies?: readonly Policy[] | undefined;
  operatorPolicies?: readonly Policy[] | undefined;
  /** Shovels (all vhosts). Those touching `vhost` become edges. Requires `vhost`. */
  shovels?: readonly ShovelRow[] | undefined;
  /** Federation links. Those of `vhost` become edges from their upstream. Requires `vhost`. */
  federationLinks?: readonly FederationLink[] | undefined;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

/**
 * Builds the graph: exchanges and queues as nodes, bindings as edges, plus the
 * edges RabbitMQ applies implicitly – dead-lettering and alternate exchanges,
 * whether configured through arguments or policies.
 */
export function buildTopology(input: TopologyInput): Topology {
  const inVhost = <T extends { vhost: string }>(o: T) =>
    input.vhost === undefined || o.vhost === input.vhost;
  const policies = (input.policies ?? []).filter(inVhost);
  const operatorPolicies = (input.operatorPolicies ?? []).filter(inVhost);
  const policyByName = new Map(policies.map((p) => [`${p.vhost}\0${p.name}`, p]));
  const operatorByName = new Map(operatorPolicies.map((p) => [`${p.vhost}\0${p.name}`, p]));

  const nodes = new Map<string, TopologyNode>();
  const edges: TopologyEdge[] = [];
  const warnings: TopologyWarning[] = [];

  const resolve = (
    vhost: string,
    kind: 'exchange' | 'queue',
    name: string,
    queueType: string | undefined,
    reportedPolicy: string | null | undefined,
    reportedOperator: string | null | undefined,
    id: string,
  ): { policy?: string; operatorPolicy?: string; user?: Arguments; operator?: Arguments } => {
    const local = <P extends Policy>(list: readonly P[]) => {
      const m = matchPolicy(
        { kind, name, queueType },
        list.filter((p) => p.vhost === vhost),
      );
      if (m && m.tiedWith.length > 0) {
        warnings.push({
          code: 'ambiguous-policy',
          message: `Policies ${[m.policy, ...m.tiedWith].map((p) => `"${p.name}"`).join(', ')} have the same priority and all match "${name}"`,
          nodeIds: [id],
        });
      }
      return m?.policy;
    };
    // Trust what the broker reports; resolve locally only when the field is absent.
    const user =
      reportedPolicy === undefined
        ? local(policies)
        : reportedPolicy
          ? policyByName.get(`${vhost}\0${reportedPolicy}`)
          : undefined;
    const operator =
      reportedOperator === undefined
        ? kind === 'queue'
          ? local(operatorPolicies)
          : undefined
        : reportedOperator
          ? operatorByName.get(`${vhost}\0${reportedOperator}`)
          : undefined;
    return {
      ...((user?.name ?? reportedPolicy) ? { policy: (user?.name ?? reportedPolicy)! } : {}),
      ...((operator?.name ?? reportedOperator)
        ? { operatorPolicy: (operator?.name ?? reportedOperator)! }
        : {}),
      ...(user ? { user: user.definition } : {}),
      ...(operator ? { operator: operator.definition } : {}),
    };
  };

  for (const x of input.exchanges.filter(inVhost)) {
    const id = exchangeId(x.vhost, x.name);
    const p = resolve(x.vhost, 'exchange', x.name, undefined, x.policy, undefined, id);
    const rates = x.message_stats;
    nodes.set(id, {
      id,
      kind: 'exchange',
      vhost: x.vhost,
      name: x.name,
      type: x.type,
      durable: x.durable,
      autoDelete: x.auto_delete,
      internal: x.internal,
      arguments: x.arguments ?? {},
      ...(p.policy ? { policy: p.policy } : {}),
      effectivePolicy: mergePolicyDefinitions(p.user, p.operator),
      builtin: x.name === '' || x.name.startsWith('amq.'),
      ...(rates
        ? {
            stats: {
              publishIn: rates.publish_in_details?.rate ?? 0,
              publishOut: rates.publish_out_details?.rate ?? 0,
            },
          }
        : {}),
    });
  }

  for (const q of input.queues.filter(inVhost)) {
    const id = queueId(q.vhost, q.name);
    const type = q.type ?? str(q.arguments?.['x-queue-type']) ?? 'classic';
    const p = resolve(q.vhost, 'queue', q.name, type, q.policy, q.operator_policy, id);
    const effective = q.effective_policy_definition ?? mergePolicyDefinitions(p.user, p.operator);
    const ms = q.message_stats;
    nodes.set(id, {
      id,
      kind: 'queue',
      vhost: q.vhost,
      name: q.name,
      type,
      durable: q.durable,
      autoDelete: q.auto_delete,
      exclusive: q.exclusive ?? false,
      arguments: q.arguments ?? {},
      ...(p.policy ? { policy: p.policy } : {}),
      ...(p.operatorPolicy ? { operatorPolicy: p.operatorPolicy } : {}),
      effectivePolicy: effective,
      builtin: false,
      ...((q.leader ?? q.node) ? { node: (q.leader ?? q.node)! } : {}),
      ...(q.members ? { members: q.members } : {}),
      stats: {
        ...(q.messages !== undefined ? { messages: q.messages } : {}),
        ...(q.messages_ready !== undefined ? { ready: q.messages_ready } : {}),
        ...(q.messages_unacknowledged !== undefined ? { unacked: q.messages_unacknowledged } : {}),
        ...(q.consumers !== undefined ? { consumers: q.consumers } : {}),
        ...(q.consumer_utilisation != null ? { consumerUtilisation: q.consumer_utilisation } : {}),
        ...(q.state ? { state: q.state } : {}),
        ...(ms
          ? {
              publishIn: ms.publish_details?.rate ?? 0,
              deliver: ms.deliver_get_details?.rate ?? 0,
              ack: ms.ack_details?.rate ?? 0,
              redeliver: ms.redeliver_details?.rate ?? 0,
            }
          : {}),
      },
    });
  }

  /** Returns the id of an exchange, creating a "missing" placeholder when it does not exist. */
  const ensureExchange = (
    vhost: string,
    name: string,
    referencedBy: string,
    what: string,
  ): string => {
    const id = exchangeId(vhost, name);
    if (!nodes.has(id)) {
      nodes.set(id, {
        id,
        kind: 'exchange',
        vhost,
        name,
        type: 'unknown',
        durable: false,
        autoDelete: false,
        arguments: {},
        effectivePolicy: {},
        builtin: false,
        missing: true,
      });
      warnings.push({
        code: 'missing-target',
        message: `${what} "${name}" does not exist – messages sent there are dropped`,
        nodeIds: [referencedBy, id],
      });
    }
    return id;
  };

  for (const b of input.bindings.filter(inVhost)) {
    const source = exchangeId(b.vhost, b.source);
    const target =
      b.destination_type === 'queue'
        ? queueId(b.vhost, b.destination)
        : exchangeId(b.vhost, b.destination);
    if (!nodes.has(source) || !nodes.has(target)) {
      continue;
    } // object deleted between requests
    edges.push({
      id: `b:${source}>${target}:${b.properties_key ?? b.routing_key}`,
      kind: 'binding',
      source,
      target,
      routingKey: b.routing_key,
      ...(b.properties_key !== undefined ? { propertiesKey: b.properties_key } : {}),
      ...(Object.keys(b.arguments ?? {}).length ? { arguments: b.arguments } : {}),
      ...(b.source === '' ? { implicit: true } : {}),
    });
  }

  /** Argument wins over policy for both DLX and alternate exchange. */
  const setting = (node: TopologyNode, argKey: string, policyKey: string) => {
    if (argKey in node.arguments) {
      return { value: str(node.arguments[argKey]), origin: 'argument' as SettingOrigin };
    }
    if (policyKey in node.effectivePolicy) {
      const origin: SettingOrigin = node.policy ? 'policy' : 'operator-policy';
      return { value: str(node.effectivePolicy[policyKey]), origin };
    }
    return undefined;
  };

  for (const node of [...nodes.values()]) {
    if (node.missing) {
      continue;
    }
    if (node.kind === 'queue') {
      const dlx = setting(node, 'x-dead-letter-exchange', 'dead-letter-exchange');
      if (dlx && dlx.value !== undefined) {
        const target = ensureExchange(node.vhost, dlx.value, node.id, 'Dead-letter exchange');
        const dlk = setting(node, 'x-dead-letter-routing-key', 'dead-letter-routing-key');
        edges.push({
          id: `d:${node.id}>${target}`,
          kind: 'dead-letter',
          source: node.id,
          target,
          ...(dlk?.value !== undefined ? { routingKey: dlk.value } : {}),
          origin: dlx.origin,
        });
      }
    } else {
      const ae = setting(node, 'alternate-exchange', 'alternate-exchange');
      if (ae?.value) {
        const target = ensureExchange(node.vhost, ae.value, node.id, 'Alternate exchange');
        edges.push({
          id: `a:${node.id}>${target}`,
          kind: 'alternate',
          source: node.id,
          target,
          origin: ae.origin,
        });
      }
    }
  }

  if (input.shovels && input.vhost !== undefined) {
    addShovels(input.vhost, input.shovels, nodes, edges);
  }
  if (input.federationLinks && input.vhost !== undefined) {
    addFederationLinks(input.vhost, input.federationLinks, nodes, edges);
  }

  return {
    vhost: input.vhost ?? null,
    nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
    edges: edges.sort((a, b) => a.id.localeCompare(b.id)),
    warnings,
    generatedAt: new Date().toISOString(),
  };
}

/** Topology without volatile stats – compare these to decide whether a re-layout is needed. */
export function structureKey(t: Topology): string {
  const nodes = t.nodes.map(({ stats: _s, ...rest }) => rest);
  return JSON.stringify([nodes, t.edges]);
}

export function extractStats(t: Topology): Record<string, NonNullable<TopologyNode['stats']>> {
  const out: Record<string, NonNullable<TopologyNode['stats']>> = {};
  for (const n of t.nodes) {
    if (n.stats) {
      out[n.id] = n.stats;
    }
  }
  return out;
}
