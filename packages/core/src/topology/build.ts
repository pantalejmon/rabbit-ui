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

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Builds the graph: exchanges and queues as nodes, bindings as edges, plus the
 * edges RabbitMQ applies implicitly – dead-lettering and alternate exchanges,
 * whether configured through arguments or policies.
 */
export function buildTopology(input: TopologyInput): Topology {
  const inVhost = <TResource extends { vhost: string }>(resource: TResource) =>
    input.vhost === undefined || resource.vhost === input.vhost;
  const policies = (input.policies ?? []).filter(inVhost);
  const operatorPolicies = (input.operatorPolicies ?? []).filter(inVhost);
  const policyByName = new Map(
    policies.map((policy) => [`${policy.vhost}\0${policy.name}`, policy]),
  );
  const operatorByName = new Map(
    operatorPolicies.map((operatorPolicy) => [
      `${operatorPolicy.vhost}\0${operatorPolicy.name}`,
      operatorPolicy,
    ]),
  );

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
    const local = <TPolicy extends Policy>(list: readonly TPolicy[]) => {
      const policyMatch = matchPolicy(
        { kind, name, queueType },
        list.filter((policy) => policy.vhost === vhost),
      );
      if (policyMatch && policyMatch.tiedWith.length > 0) {
        warnings.push({
          code: 'ambiguous-policy',
          message: `Policies ${[policyMatch.policy, ...policyMatch.tiedWith].map((policy) => `"${policy.name}"`).join(', ')} have the same priority and all match "${name}"`,
          nodeIds: [id],
        });
      }
      return policyMatch?.policy;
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

  for (const exchange of input.exchanges.filter(inVhost)) {
    const id = exchangeId(exchange.vhost, exchange.name);
    const resolved = resolve(
      exchange.vhost,
      'exchange',
      exchange.name,
      undefined,
      exchange.policy,
      undefined,
      id,
    );
    const rates = exchange.message_stats;
    nodes.set(id, {
      id,
      kind: 'exchange',
      vhost: exchange.vhost,
      name: exchange.name,
      type: exchange.type,
      durable: exchange.durable,
      autoDelete: exchange.auto_delete,
      internal: exchange.internal,
      arguments: exchange.arguments ?? {},
      ...(resolved.policy ? { policy: resolved.policy } : {}),
      effectivePolicy: mergePolicyDefinitions(resolved.user, resolved.operator),
      builtin: exchange.name === '' || exchange.name.startsWith('amq.'),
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

  for (const queue of input.queues.filter(inVhost)) {
    const id = queueId(queue.vhost, queue.name);
    const type = queue.type ?? str(queue.arguments?.['x-queue-type']) ?? 'classic';
    const resolved = resolve(
      queue.vhost,
      'queue',
      queue.name,
      type,
      queue.policy,
      queue.operator_policy,
      id,
    );
    const effective =
      queue.effective_policy_definition ?? mergePolicyDefinitions(resolved.user, resolved.operator);
    const ms = queue.message_stats;
    nodes.set(id, {
      id,
      kind: 'queue',
      vhost: queue.vhost,
      name: queue.name,
      type,
      durable: queue.durable,
      autoDelete: queue.auto_delete,
      exclusive: queue.exclusive ?? false,
      arguments: queue.arguments ?? {},
      ...(resolved.policy ? { policy: resolved.policy } : {}),
      ...(resolved.operatorPolicy ? { operatorPolicy: resolved.operatorPolicy } : {}),
      effectivePolicy: effective,
      builtin: false,
      ...((queue.leader ?? queue.node) ? { node: (queue.leader ?? queue.node)! } : {}),
      ...(queue.members ? { members: queue.members } : {}),
      stats: {
        ...(queue.messages !== undefined ? { messages: queue.messages } : {}),
        ...(queue.messages_ready !== undefined ? { ready: queue.messages_ready } : {}),
        ...(queue.messages_unacknowledged !== undefined
          ? { unacked: queue.messages_unacknowledged }
          : {}),
        ...(queue.consumers !== undefined ? { consumers: queue.consumers } : {}),
        ...(queue.consumer_utilisation != null
          ? { consumerUtilisation: queue.consumer_utilisation }
          : {}),
        ...(queue.state ? { state: queue.state } : {}),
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

  for (const binding of input.bindings.filter(inVhost)) {
    const source = exchangeId(binding.vhost, binding.source);
    const target =
      binding.destination_type === 'queue'
        ? queueId(binding.vhost, binding.destination)
        : exchangeId(binding.vhost, binding.destination);
    if (!nodes.has(source) || !nodes.has(target)) {
      continue;
    } // object deleted between requests
    edges.push({
      id: `b:${source}>${target}:${binding.properties_key ?? binding.routing_key}`,
      kind: 'binding',
      source,
      target,
      routingKey: binding.routing_key,
      ...(binding.properties_key !== undefined ? { propertiesKey: binding.properties_key } : {}),
      ...(Object.keys(binding.arguments ?? {}).length ? { arguments: binding.arguments } : {}),
      ...(binding.source === '' ? { implicit: true } : {}),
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
    nodes: [...nodes.values()].sort((leftNode, rightNode) =>
      leftNode.id.localeCompare(rightNode.id),
    ),
    edges: edges.sort((leftEdge, rightEdge) => leftEdge.id.localeCompare(rightEdge.id)),
    warnings,
    generatedAt: new Date().toISOString(),
  };
}

/** Topology without volatile stats – compare these to decide whether a re-layout is needed. */
export function structureKey(topology: Topology): string {
  const nodes = topology.nodes.map(({ stats: _s, ...rest }) => rest);
  return JSON.stringify([nodes, topology.edges]);
}

export function extractStats(
  topology: Topology,
): Record<string, NonNullable<TopologyNode['stats']>> {
  const out: Record<string, NonNullable<TopologyNode['stats']>> = {};
  for (const node of topology.nodes) {
    if (node.stats) {
      out[node.id] = node.stats;
    }
  }
  return out;
}
