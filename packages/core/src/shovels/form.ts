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

const str = (value: unknown) => (typeof value === 'string' ? value : undefined);
const uris = (value: unknown) =>
  Array.isArray(value) ? value.map(String) : typeof value === 'string' ? [value] : [];

function parseDeleteAfter(value: unknown): DeleteAfter {
  if (typeof value === 'number') {
    return value;
  }
  if (value === 'queue-length') {
    return 'queue-length';
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return Number(value);
  }
  return 'never';
}

/** Parameter value → form. Unknown keys end up in `extra`. */
export function shovelFormFromValue(name: string, vhost: string, value: ShovelValue): ShovelForm {
  const srcProto: ShovelProtocol = value['src-protocol'] === 'amqp10' ? 'amqp10' : 'amqp091';
  const destProto: ShovelProtocol = value['dest-protocol'] === 'amqp10' ? 'amqp10' : 'amqp091';
  const srcTarget =
    srcProto === 'amqp10' ? 'address' : 'src-exchange' in value ? 'exchange' : 'queue';
  const destTarget =
    destProto === 'amqp10'
      ? 'address'
      : 'dest-exchange' in value
        ? 'exchange'
        : 'dest-queue' in value
          ? 'queue'
          : 'original';
  const extra = Object.fromEntries(Object.entries(value).filter(([key]) => !MODELLED.has(key)));
  return {
    name,
    vhost,
    src: {
      protocol: srcProto,
      uris: uris(value['src-uri']),
      target: srcTarget,
      name:
        str(
          value[
            srcTarget === 'address'
              ? 'src-address'
              : srcTarget === 'exchange'
                ? 'src-exchange'
                : 'src-queue'
          ],
        ) ?? '',
      routingKey: str(value['src-exchange-key']) ?? '',
      predeclared: value['src-predeclared'] === true,
      prefetchCount:
        typeof value['src-prefetch-count'] === 'number' ? value['src-prefetch-count'] : undefined,
      deleteAfter: parseDeleteAfter(value['src-delete-after']),
    },
    dest: {
      protocol: destProto,
      uris: uris(value['dest-uri']),
      target: destTarget,
      name:
        destTarget === 'original'
          ? ''
          : (str(
              value[
                destTarget === 'address'
                  ? 'dest-address'
                  : destTarget === 'exchange'
                    ? 'dest-exchange'
                    : 'dest-queue'
              ],
            ) ?? ''),
      routingKey: str(value['dest-exchange-key']) ?? '',
      predeclared: value['dest-predeclared'] === true,
      addForwardHeaders: value['dest-add-forward-headers'] === true,
      addTimestampHeader: value['dest-add-timestamp-header'] === true,
    },
    ackMode:
      (['on-confirm', 'on-publish', 'no-ack'] as const).find(
        (mode) => mode === value['ack-mode'],
      ) ?? 'on-confirm',
    reconnectDelay:
      typeof value['reconnect-delay'] === 'number' ? value['reconnect-delay'] : undefined,
    extra,
  };
}

/** Form → parameter value accepted by `PUT /api/parameters/shovel/…`. */
export function shovelValueFromForm(shovelForm: ShovelForm): ShovelValue {
  const value: ShovelValue = { ...shovelForm.extra };
  const uriValue = (list: string[]) => {
    const clean = list.map((uri) => uri.trim()).filter(Boolean);
    return clean.length === 1 ? clean[0] : clean;
  };

  value['src-protocol'] = shovelForm.src.protocol;
  value['src-uri'] = uriValue(shovelForm.src.uris);
  if (shovelForm.src.protocol === 'amqp10') {
    value['src-address'] = shovelForm.src.name;
  } else if (shovelForm.src.target === 'exchange') {
    value['src-exchange'] = shovelForm.src.name;
    if (shovelForm.src.routingKey) {
      value['src-exchange-key'] = shovelForm.src.routingKey;
    }
  } else {
    value['src-queue'] = shovelForm.src.name;
  }
  if (shovelForm.src.prefetchCount !== undefined) {
    value['src-prefetch-count'] = shovelForm.src.prefetchCount;
  }
  if (shovelForm.src.deleteAfter !== 'never') {
    value['src-delete-after'] = shovelForm.src.deleteAfter;
  }
  if (shovelForm.src.predeclared && shovelForm.src.protocol === 'amqp091') {
    value['src-predeclared'] = true;
  }

  value['dest-protocol'] = shovelForm.dest.protocol;
  value['dest-uri'] = uriValue(shovelForm.dest.uris);
  if (shovelForm.dest.protocol === 'amqp10') {
    value['dest-address'] = shovelForm.dest.name;
  } else if (shovelForm.dest.target === 'exchange') {
    value['dest-exchange'] = shovelForm.dest.name;
    if (shovelForm.dest.routingKey) {
      value['dest-exchange-key'] = shovelForm.dest.routingKey;
    }
  } else if (shovelForm.dest.target === 'queue') {
    value['dest-queue'] = shovelForm.dest.name;
  }
  if (shovelForm.dest.predeclared && shovelForm.dest.protocol === 'amqp091') {
    value['dest-predeclared'] = true;
  }
  if (shovelForm.dest.addForwardHeaders) {
    value['dest-add-forward-headers'] = true;
  }
  if (shovelForm.dest.addTimestampHeader) {
    value['dest-add-timestamp-header'] = true;
  }

  value['ack-mode'] = shovelForm.ackMode;
  if (shovelForm.reconnectDelay !== undefined) {
    value['reconnect-delay'] = shovelForm.reconnectDelay;
  }
  return value;
}
