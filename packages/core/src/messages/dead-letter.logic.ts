import type { DeathReason, DeathRecord } from './dead-letter.dto.js';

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
