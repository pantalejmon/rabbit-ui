/** Raw value of a dynamic shovel runtime parameter (`/api/parameters/shovel/{vhost}/{name}`). */
export type ShovelValue = Record<string, unknown>;

export type ShovelProtocol = 'amqp091' | 'amqp10';
export type AckMode = 'on-confirm' | 'on-publish' | 'no-ack';
/** `never`, `queue-length` (messages present when the shovel starts) or a message count. */
export type DeleteAfter = 'never' | 'queue-length' | number;

export interface ShovelEndpointForm {
  protocol: ShovelProtocol;
  /** Several URIs = failover list, tried in random order. */
  uris: string[];
  /** Source: queue | exchange | address. Destination: also `original` (keep exchange & key). */
  target: 'queue' | 'exchange' | 'address' | 'original';
  /** Queue, exchange or AMQP 1.0 address. */
  name: string;
  /** Source: binding key of the temporary queue. Destination: routing key override. */
  routingKey: string;
  /** Use existing queues/exchanges only – do not declare them. */
  predeclared: boolean;
}

export interface ShovelForm {
  name: string;
  /** Vhost the shovel definition lives in (not necessarily the one it reads from). */
  vhost: string;
  src: ShovelEndpointForm & { prefetchCount?: number | undefined; deleteAfter: DeleteAfter };
  dest: ShovelEndpointForm & { addForwardHeaders: boolean; addTimestampHeader: boolean };
  ackMode: AckMode;
  /** Seconds between reconnect attempts. */
  reconnectDelay?: number | undefined;
  /** Keys rabbit-ui does not model – preserved verbatim on save. */
  extra: ShovelValue;
}

const MODELLED = new Set([
  'src-protocol',
  'src-uri',
  'src-queue',
  'src-exchange',
  'src-exchange-key',
  'src-address',
  'src-prefetch-count',
  'src-delete-after',
  'src-predeclared',
  'dest-protocol',
  'dest-uri',
  'dest-queue',
  'dest-exchange',
  'dest-exchange-key',
  'dest-address',
  'dest-add-forward-headers',
  'dest-add-timestamp-header',
  'dest-predeclared',
  'ack-mode',
  'reconnect-delay',
]);

export function emptyShovelForm(vhost = '/'): ShovelForm {
  return {
    name: '',
    vhost,
    src: {
      protocol: 'amqp091',
      uris: ['amqp://'],
      target: 'queue',
      name: '',
      routingKey: '',
      predeclared: false,
      deleteAfter: 'never',
    },
    dest: {
      protocol: 'amqp091',
      uris: [''],
      target: 'queue',
      name: '',
      routingKey: '',
      predeclared: false,
      addForwardHeaders: false,
      addTimestampHeader: false,
    },
    ackMode: 'on-confirm',
    extra: {},
  };
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const uris = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? [v] : []);

function parseDeleteAfter(v: unknown): DeleteAfter {
  if (typeof v === 'number') {
    return v;
  }
  if (v === 'queue-length') {
    return 'queue-length';
  }
  if (typeof v === 'string' && /^\d+$/.test(v)) {
    return Number(v);
  }
  return 'never';
}

/** Parameter value → form. Unknown keys end up in `extra`. */
export function shovelFormFromValue(name: string, vhost: string, v: ShovelValue): ShovelForm {
  const srcProto: ShovelProtocol = v['src-protocol'] === 'amqp10' ? 'amqp10' : 'amqp091';
  const destProto: ShovelProtocol = v['dest-protocol'] === 'amqp10' ? 'amqp10' : 'amqp091';
  const srcTarget = srcProto === 'amqp10' ? 'address' : 'src-exchange' in v ? 'exchange' : 'queue';
  const destTarget =
    destProto === 'amqp10'
      ? 'address'
      : 'dest-exchange' in v
        ? 'exchange'
        : 'dest-queue' in v
          ? 'queue'
          : 'original';
  const extra = Object.fromEntries(Object.entries(v).filter(([k]) => !MODELLED.has(k)));
  return {
    name,
    vhost,
    src: {
      protocol: srcProto,
      uris: uris(v['src-uri']),
      target: srcTarget,
      name:
        str(
          v[
            srcTarget === 'address'
              ? 'src-address'
              : srcTarget === 'exchange'
                ? 'src-exchange'
                : 'src-queue'
          ],
        ) ?? '',
      routingKey: str(v['src-exchange-key']) ?? '',
      predeclared: v['src-predeclared'] === true,
      prefetchCount:
        typeof v['src-prefetch-count'] === 'number' ? v['src-prefetch-count'] : undefined,
      deleteAfter: parseDeleteAfter(v['src-delete-after']),
    },
    dest: {
      protocol: destProto,
      uris: uris(v['dest-uri']),
      target: destTarget,
      name:
        destTarget === 'original'
          ? ''
          : (str(
              v[
                destTarget === 'address'
                  ? 'dest-address'
                  : destTarget === 'exchange'
                    ? 'dest-exchange'
                    : 'dest-queue'
              ],
            ) ?? ''),
      routingKey: str(v['dest-exchange-key']) ?? '',
      predeclared: v['dest-predeclared'] === true,
      addForwardHeaders: v['dest-add-forward-headers'] === true,
      addTimestampHeader: v['dest-add-timestamp-header'] === true,
    },
    ackMode:
      (['on-confirm', 'on-publish', 'no-ack'] as const).find((m) => m === v['ack-mode']) ??
      'on-confirm',
    reconnectDelay: typeof v['reconnect-delay'] === 'number' ? v['reconnect-delay'] : undefined,
    extra,
  };
}

/** Form → parameter value accepted by `PUT /api/parameters/shovel/…`. */
export function shovelValueFromForm(f: ShovelForm): ShovelValue {
  const v: ShovelValue = { ...f.extra };
  const uriValue = (list: string[]) => {
    const clean = list.map((u) => u.trim()).filter(Boolean);
    return clean.length === 1 ? clean[0] : clean;
  };

  v['src-protocol'] = f.src.protocol;
  v['src-uri'] = uriValue(f.src.uris);
  if (f.src.protocol === 'amqp10') {
    v['src-address'] = f.src.name;
  } else if (f.src.target === 'exchange') {
    v['src-exchange'] = f.src.name;
    if (f.src.routingKey) {
      v['src-exchange-key'] = f.src.routingKey;
    }
  } else {
    v['src-queue'] = f.src.name;
  }
  if (f.src.prefetchCount !== undefined) {
    v['src-prefetch-count'] = f.src.prefetchCount;
  }
  if (f.src.deleteAfter !== 'never') {
    v['src-delete-after'] = f.src.deleteAfter;
  }
  if (f.src.predeclared && f.src.protocol === 'amqp091') {
    v['src-predeclared'] = true;
  }

  v['dest-protocol'] = f.dest.protocol;
  v['dest-uri'] = uriValue(f.dest.uris);
  if (f.dest.protocol === 'amqp10') {
    v['dest-address'] = f.dest.name;
  } else if (f.dest.target === 'exchange') {
    v['dest-exchange'] = f.dest.name;
    if (f.dest.routingKey) {
      v['dest-exchange-key'] = f.dest.routingKey;
    }
  } else if (f.dest.target === 'queue') {
    v['dest-queue'] = f.dest.name;
  }
  if (f.dest.predeclared && f.dest.protocol === 'amqp091') {
    v['dest-predeclared'] = true;
  }
  if (f.dest.addForwardHeaders) {
    v['dest-add-forward-headers'] = true;
  }
  if (f.dest.addTimestampHeader) {
    v['dest-add-timestamp-header'] = true;
  }

  v['ack-mode'] = f.ackMode;
  if (f.reconnectDelay !== undefined) {
    v['reconnect-delay'] = f.reconnectDelay;
  }
  return v;
}
