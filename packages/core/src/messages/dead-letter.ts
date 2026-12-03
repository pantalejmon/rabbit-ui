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

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Reads `x-death` from message headers. The newest death comes first. Entries
 * that do not look like RabbitMQ's are skipped – headers are publisher-controlled.
 */
export function deathRecords(headers: Record<string, unknown> | undefined): DeathRecord[] {
  const raw = headers?.['x-death'];
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(isRecord).flatMap((d) => {
    if (typeof d.queue !== 'string' || typeof d.reason !== 'string') {
      return [];
    }
    const record: DeathRecord = {
      queue: d.queue,
      reason: d.reason,
      count: typeof d.count === 'number' ? d.count : 1,
      exchange: typeof d.exchange === 'string' ? d.exchange : '',
      routingKeys: Array.isArray(d['routing-keys'])
        ? d['routing-keys'].filter((k): k is string => typeof k === 'string')
        : [],
      ...(typeof d.time === 'number' ? { time: d.time } : {}),
    };
    return [record];
  });
}
