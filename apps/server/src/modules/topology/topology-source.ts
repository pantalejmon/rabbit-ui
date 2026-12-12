import { isManagementApiError } from '@rabbit-ui/core/management/errors';
import type {
  Binding,
  Exchange,
  FederationLink,
  Policy,
  Queue,
  RuntimeParameter,
  ShovelStatus,
} from '@rabbit-ui/core/management/resources';
import type { ShovelValue } from '@rabbit-ui/core/shovels/form';
import { mergeShovels } from '@rabbit-ui/core/shovels/list';
import type { Caller } from '../../platform/auth/caller.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';

/** Only the fields the graph uses – a big reduction on brokers with many queues. */
const QUEUE_COLUMNS = [
  'name',
  'vhost',
  'type',
  'durable',
  'auto_delete',
  'exclusive',
  'arguments',
  'policy',
  'operator_policy',
  'effective_policy_definition',
  'node',
  'leader',
  'members',
  'state',
  'messages',
  'messages_ready',
  'messages_unacknowledged',
  'consumers',
  'consumer_utilisation',
  'message_stats.publish_details.rate',
  'message_stats.deliver_get_details.rate',
  'message_stats.ack_details.rate',
  'message_stats.redeliver_details.rate',
];
/**
 * What changes between structure refreshes: counts, rates, state and where the queue runs. A tick
 * without a structure refresh reads only these – a third of the bytes on 5 000 queues.
 */
const QUEUE_STATS_COLUMNS = [
  'name',
  'node',
  'leader',
  'members',
  'state',
  'messages',
  'messages_ready',
  'messages_unacknowledged',
  'consumers',
  'consumer_utilisation',
  'message_stats.publish_details.rate',
  'message_stats.deliver_get_details.rate',
  'message_stats.ack_details.rate',
  'message_stats.redeliver_details.rate',
];

/**
 * The previous queues with fresh stats. A queue missing from `stats` keeps its old figures and one
 * that is new is left out: both are structure changes, which the next structure refresh brings.
 */
export function mergeQueueStats(previous: readonly Queue[], stats: readonly Queue[]): Queue[] {
  const byName = new Map(stats.map((s) => [s.name, s]));
  return previous.map((q) => {
    const fresh = byName.get(q.name);
    return fresh ? { ...q, ...fresh, vhost: q.vhost } : q;
  });
}

const EXCHANGE_COLUMNS = [
  'name',
  'vhost',
  'type',
  'durable',
  'auto_delete',
  'internal',
  'arguments',
  'policy',
  'message_stats.publish_in_details.rate',
  'message_stats.publish_out_details.rate',
];

export interface RawTopology {
  exchanges: Exchange[];
  queues: Queue[];
  bindings: Binding[];
  policies: Policy[];
  operatorPolicies: Policy[];
  shovelDefs: Array<RuntimeParameter<ShovelValue>> | undefined;
  shovelStatus: ShovelStatus[] | undefined;
  federationLinks: FederationLink[] | undefined;
}

export function toBuildInput(raw: RawTopology) {
  const { shovelDefs, shovelStatus, ...rest } = raw;
  const shovels = shovelDefs || shovelStatus ? mergeShovels(shovelDefs, shovelStatus) : undefined;
  return { ...rest, shovels };
}

export async function fetchRaw(
  registry: ConnectionRegistry,
  caller: Caller,
  connId: string,
  vhost: string,
  structure: boolean,
  previous?: RawTopology,
): Promise<RawTopology> {
  const c = registry.client(connId, caller);
  /** Policies are optional context – a user without access still gets a graph. */
  const optional = <T>(p: Promise<T[]>) =>
    p.catch((e: unknown) => {
      if (
        isManagementApiError(e) &&
        (e.kind === 'forbidden' || e.kind === 'unauthorized' || e.kind === 'not_found')
      ) {
        return [] as T[];
      }
      throw e;
    });
  const maybe = <T>(p: Promise<T[]>) =>
    p.catch((e: unknown) => {
      if (
        isManagementApiError(e) &&
        (e.kind === 'forbidden' || e.kind === 'unauthorized' || e.kind === 'not_found')
      ) {
        return undefined;
      }
      throw e;
    });
  const needStructure = structure || !previous;
  const [
    exchanges,
    queues,
    bindings,
    policies,
    operatorPolicies,
    shovelDefs,
    shovelStatus,
    federationLinks,
  ] = await Promise.all([
    c.exchanges(vhost, { columns: EXCHANGE_COLUMNS }),
    needStructure
      ? c.queues(vhost, { columns: QUEUE_COLUMNS })
      : c
          .queues(vhost, { columns: QUEUE_STATS_COLUMNS })
          .then((stats) => mergeQueueStats(previous!.queues, stats)),
    needStructure ? c.bindings(vhost) : Promise.resolve(previous!.bindings),
    needStructure ? optional(c.policies(vhost)) : Promise.resolve(previous!.policies),
    needStructure
      ? optional(c.operatorPolicies(vhost))
      : Promise.resolve(previous!.operatorPolicies),
    // Shovels are listed for all vhosts: one defined elsewhere may read from or write to this one.
    needStructure
      ? maybe(c.parameters<ShovelValue>('shovel'))
      : Promise.resolve(previous!.shovelDefs),
    // Status changes (running → terminated) emit no events – poll every tick.
    maybe(c.shovels()),
    // Neither do link states; 404 without rabbitmq_federation_management.
    maybe(c.federationLinks(vhost)),
  ]);
  return {
    exchanges,
    queues,
    bindings,
    policies,
    operatorPolicies,
    shovelDefs,
    shovelStatus,
    federationLinks,
  };
}
