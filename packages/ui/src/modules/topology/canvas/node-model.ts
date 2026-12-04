import {
  managedKey,
  resourceLabel,
  type ManagedObject,
} from '@rabbit-ui/core/kubernetes/topology-operator';
import type { Node } from '@xyflow/react';
import type { CompareStatus } from '@rabbit-ui/core/definitions/compare';
import type { NodeStats, TopologyNode } from '@rabbit-ui/core/topology/model';

export const NODE_SIZE = {
  exchange: { width: 220, height: 64 },
  queue: { width: 244, height: 76 },
  remote: { width: 232, height: 66 },
  client: { width: 220, height: 66 },
} as const;

export type GraphNode = Node<{ node: TopologyNode }, TopologyNode['kind']>;

export type QueueHealth = 'ok' | 'warn' | 'err';

const HEALTHY_QUEUE_STATES: ReadonlySet<string | undefined> = new Set([
  'running',
  'idle',
  'minority',
  undefined,
]);

/** Health of a queue at a glance – drives the colour of the node's edge. */
export function queueHealth(stats: NodeStats | undefined): QueueHealth {
  if (!stats) {
    return 'ok';
  }
  if (!HEALTHY_QUEUE_STATES.has(stats.state)) {
    return 'err';
  }
  return (stats.messages ?? 0) > 0 && (stats.consumers ?? 0) === 0 ? 'warn' : 'ok';
}

export interface NodeFlag {
  label: string;
  title: string;
  tone?: 'ok' | 'warn' | 'err' | 'info';
}

/** Compare page: the side an object is on, in words – the colour alone does not say it. */
export function diffFlag(status: CompareStatus | undefined): NodeFlag | undefined {
  switch (status) {
    case 'only-source':
      return {
        label: 'Source only',
        tone: 'ok',
        title: 'Only in the source – missing in the target',
      };
    case 'only-target':
      return { label: 'Target only', tone: 'err', title: 'Only in the target – not in the source' };
    case 'changed':
      return { label: 'Changed', tone: 'warn', title: 'On both sides, with different properties' };
    default:
      return undefined;
  }
}

/** An object the Messaging Topology Operator declares – edits here may be undone. */
export function managedFlag(
  node: TopologyNode,
  managed: ReadonlyMap<string, ManagedObject> | undefined,
): NodeFlag | undefined {
  if ((node.kind !== 'exchange' && node.kind !== 'queue') || !managed) {
    return undefined;
  }
  const object = managed.get(managedKey(node.kind, node.vhost, node.name));
  return (
    object && { label: 'Kubernetes', tone: 'info', title: `Declared by ${resourceLabel(object)}` }
  );
}

/** Short markers for settings that change how an object behaves. */
export function nodeFlags(node: TopologyNode): NodeFlag[] {
  const flags: NodeFlag[] = [];
  const args = node.arguments;
  const policy = node.effectivePolicy;
  const has = (argument: string, policyKey: string) => argument in args || policyKey in policy;
  if (node.kind === 'queue') {
    if (has('x-dead-letter-exchange', 'dead-letter-exchange')) {
      flags.push({ label: 'DLX', title: 'Dead-lettering configured' });
    }
    if (has('x-message-ttl', 'message-ttl')) {
      flags.push({ label: 'TTL', title: 'Message TTL' });
    }
    if (has('x-max-length', 'max-length') || has('x-max-length-bytes', 'max-length-bytes')) {
      flags.push({ label: 'Limit', title: 'Length limit' });
    }
    if (node.exclusive) {
      flags.push({ label: 'Excl', title: 'Exclusive to one connection' });
    }
    if (!node.durable) {
      flags.push({
        label: 'Transient',
        tone: 'warn',
        title: 'Not durable – lost on broker restart',
      });
    }
  } else if (node.kind === 'exchange') {
    if (node.internal) {
      flags.push({ label: 'Internal', title: 'Internal – clients cannot publish to it' });
    }
    if (has('alternate-exchange', 'alternate-exchange')) {
      flags.push({ label: 'AE', title: 'Alternate exchange configured' });
    }
  }
  if (node.autoDelete) {
    flags.push({ label: 'Auto-del', title: 'Auto-delete' });
  }
  if (node.missing) {
    flags.push({ label: 'Missing', tone: 'err', title: 'Referenced but does not exist' });
  }
  return flags;
}
