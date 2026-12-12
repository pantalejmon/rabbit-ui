/** Why RabbitMQ dead-lettered a message (`reason` in `x-death`). */
export type DeathReason = 'rejected' | 'expired' | 'maxlen' | 'delivery_limit';

/** One entry of the `x-death` header: a queue the message died in, aggregated by queue and reason. */
export interface DeathRecord {
  queue: string;
  reason: DeathReason | string;
  /** How many times the message died in this queue for this reason. */
  count: number;
  /** Exchange and routing keys the message was originally published with. */
  exchange: string;
  routingKeys: string[];
  /** Seconds since the epoch of the most recent death. */
  time?: number;
}

export const DEATH_REASON_LABEL: Record<DeathReason, string> = {
  rejected: 'Rejected by a consumer without requeue',
  expired: 'Message TTL expired',
  maxlen: 'Queue length limit exceeded',
  delivery_limit: 'Delivery limit of a quorum queue reached',
};

export function deathReasonLabel(reason: string): string {
  return DEATH_REASON_LABEL[reason as DeathReason] ?? reason;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads `x-death` from message headers. The newest death comes first. Entries
 * that do not look like RabbitMQ's are skipped – headers are publisher-controlled.
 */
export function deathRecords(headers: Record<string, unknown> | undefined): DeathRecord[] {
  const raw = headers?.['x-death'];
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(isRecord).flatMap((death) => {
    if (typeof death.queue !== 'string' || typeof death.reason !== 'string') {
      return [];
    }
    const record: DeathRecord = {
      queue: death.queue,
      reason: death.reason,
      count: typeof death.count === 'number' ? death.count : 1,
      exchange: typeof death.exchange === 'string' ? death.exchange : '',
      routingKeys: Array.isArray(death['routing-keys'])
        ? death['routing-keys'].filter((key): key is string => typeof key === 'string')
        : [],
      ...(typeof death.time === 'number' ? { time: death.time } : {}),
    };
    return [record];
  });
}
