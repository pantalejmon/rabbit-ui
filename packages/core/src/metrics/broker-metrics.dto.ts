/** What the broker reported at `at` (ms), by topology node id. */
export interface MetricsSnapshot {
  at: number;
  queues: ReadonlyMap<string, QueueSample>;
  exchanges: ReadonlyMap<string, ExchangeSample>;
}

/** Counters and gauges of one queue at one moment. Counters are totals since the queue started. */
export interface QueueSample {
  messages?: number;
  ready?: number;
  unacked?: number;
  consumers?: number;
  consumerUtilisation?: number;
  published: number;
  deliverGet: number;
  acked: number;
  redelivered: number;
}

export interface ExchangeSample {
  published: number;
  routed: number;
}
