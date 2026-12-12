import type { Queue } from '@rabbit-ui/core/management/resources.dto';

export interface ConsumerDetail {
  consumer_tag: string;
  prefetch_count: number;
  ack_required: boolean;
  channel_details?: { connection_name?: string; peer_host?: string };
}

export type QueueDetail = Queue & { consumer_details?: ConsumerDetail[] };
