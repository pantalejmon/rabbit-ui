export interface BrokerEvent {
  /** e.g. `queue.created`, `binding.deleted`, `policy.set` */
  type: string;
  vhost: string | undefined;
}

export type EventWatcherState =
  { status: 'connecting' } | { status: 'active' } | { status: 'failed'; reason: string };
