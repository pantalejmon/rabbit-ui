/*
 * Types for RabbitMQ Management HTTP API resources.
 *
 * Only fields rabbit-ui relies on are typed. Fields that depend on the broker
 * version, enabled plugins, user tags or stats settings are optional – code must
 * not assume they are present.
 */

export type Arguments = Record<string, unknown>;

/** `{ rate: number }` companion of a counter, e.g. `messages_details`. */
export interface RateDetails {
  rate: number;
}

export interface MessageStats {
  publish?: number;
  publish_details?: RateDetails;
  publish_in?: number;
  publish_in_details?: RateDetails;
  publish_out?: number;
  publish_out_details?: RateDetails;
  confirm?: number;
  confirm_details?: RateDetails;
  deliver_get?: number;
  deliver_get_details?: RateDetails;
  ack?: number;
  ack_details?: RateDetails;
  redeliver?: number;
  redeliver_details?: RateDetails;
  drop_unroutable?: number;
  drop_unroutable_details?: RateDetails;
  return_unroutable?: number;
  return_unroutable_details?: RateDetails;
}

export interface ExchangeType {
  name: string;
  description?: string;
  enabled?: boolean;
}

export interface Overview {
  rabbitmq_version: string;
  management_version: string;
  erlang_version?: string;
  erlang_full_version?: string;
  product_name?: string;
  product_version?: string;
  cluster_name: string;
  node: string;
  rates_mode?: 'none' | 'basic' | 'detailed';
  /** `true` when management metrics collection is disabled – no rates. */
  disable_stats?: boolean;
  enable_queue_totals?: boolean;
  default_queue_type?: string;
  exchange_types?: ExchangeType[];
  object_totals?: {
    channels: number;
    connections: number;
    consumers: number;
    exchanges: number;
    queues: number;
  };
  queue_totals?: {
    messages?: number;
    messages_ready?: number;
    messages_unacknowledged?: number;
    messages_details?: RateDetails;
  };
  message_stats?: MessageStats;
  listeners?: Array<{ node: string; protocol: string; ip_address: string; port: number }>;
}

export interface Node {
  name: string;
  type?: 'disc' | 'ram';
  running: boolean;
  uptime?: number;
  mem_used?: number;
  mem_limit?: number;
  mem_alarm?: boolean;
  disk_free?: number;
  disk_free_limit?: number;
  disk_free_alarm?: boolean;
  fd_used?: number;
  fd_total?: number;
  sockets_used?: number;
  sockets_total?: number;
  proc_used?: number;
  proc_total?: number;
  processors?: number;
  rabbitmq_version?: string;
  enabled_plugins?: string[];
  partitions?: string[];
  being_drained?: boolean;
}

export interface WhoAmI {
  name: string;
  tags: string[] | string;
  is_internal_user?: boolean;
}

export interface Vhost {
  name: string;
  description?: string;
  tags?: string[];
  default_queue_type?: string;
  tracing?: boolean;
  messages?: number;
  messages_ready?: number;
  messages_unacknowledged?: number;
  cluster_state?: Record<string, string>;
}

export type BuiltInExchangeType = 'direct' | 'fanout' | 'topic' | 'headers';

export interface Exchange {
  name: string;
  vhost: string;
  /** Built-in or plugin type such as `x-consistent-hash`. */
  type: BuiltInExchangeType | (string & {});
  durable: boolean;
  auto_delete: boolean;
  internal: boolean;
  arguments: Arguments;
  policy?: string | null;
  message_stats?: MessageStats;
  user_who_performed_action?: string;
}

export type QueueType = 'classic' | 'quorum' | 'stream';

export interface Queue {
  name: string;
  vhost: string;
  type?: QueueType | (string & {});
  durable: boolean;
  auto_delete: boolean;
  exclusive?: boolean;
  arguments: Arguments;
  node?: string;
  leader?: string;
  members?: string[];
  online?: string[];
  state?: string;
  policy?: string | null;
  operator_policy?: string | null;
  effective_policy_definition?: Arguments;
  consumers?: number;
  consumer_capacity?: number;
  consumer_utilisation?: number;
  messages?: number;
  messages_details?: RateDetails;
  messages_ready?: number;
  messages_ready_details?: RateDetails;
  messages_unacknowledged?: number;
  messages_unacknowledged_details?: RateDetails;
  message_bytes?: number;
  memory?: number;
  delivery_limit?: number;
  message_stats?: MessageStats;
}

export type BindingDestinationType = 'queue' | 'exchange';

export interface Binding {
  /** Source exchange. Empty string is the default exchange. */
  source: string;
  vhost: string;
  destination: string;
  destination_type: BindingDestinationType;
  routing_key: string;
  arguments: Arguments;
  properties_key: string;
}

export interface Consumer {
  consumer_tag: string;
  queue: { name: string; vhost: string };
  channel_details: {
    name: string;
    number?: number;
    connection_name?: string;
    peer_host?: string;
    peer_port?: number;
    user?: string;
  };
  ack_required: boolean;
  exclusive: boolean;
  prefetch_count: number;
  active?: boolean;
  activity_status?: string;
  arguments?: Arguments;
}

export interface Connection {
  name: string;
  vhost: string;
  user: string;
  /** `direct`: opened inside the broker (shovels, federation links). */
  type?: 'network' | 'direct';
  node?: string;
  state?: string;
  protocol?: string;
  peer_host?: string;
  peer_port?: number;
  ssl?: boolean;
  channels?: number;
  connected_at?: number;
  client_properties?: {
    connection_name?: string;
    product?: string;
    version?: string;
    platform?: string;
    [key: string]: unknown;
  };
}

export interface Channel {
  name: string;
  vhost: string;
  user: string;
  number: number;
  node?: string;
  state?: string;
  prefetch_count?: number;
  consumer_count?: number;
  messages_unacknowledged?: number;
  confirm?: boolean;
  transactional?: boolean;
  connection_details?: { name: string; peer_host?: string; peer_port?: number };
  message_stats?: MessageStats;
}

/** `GET /api/channels/:name` – `publishes` is filled only with `rates_mode = detailed`. */
export interface ChannelDetail extends Channel {
  publishes?: Array<{
    exchange: { name: string; vhost: string };
    stats?: { publish?: number; publish_details?: RateDetails };
  }>;
}

export type PolicyApplyTo =
  'queues' | 'exchanges' | 'all' | 'classic_queues' | 'quorum_queues' | 'streams';

export interface Policy {
  name: string;
  vhost: string;
  pattern: string;
  'apply-to': PolicyApplyTo | (string & {});
  priority: number;
  definition: Arguments;
}

export interface RuntimeParameter<TValue = unknown> {
  name: string;
  vhost: string;
  component: string;
  value: TValue;
}

export interface Permission {
  user: string;
  vhost: string;
  configure: string;
  write: string;
  read: string;
}

/** Entry of `/api/federation-links`: one link of a federated exchange or queue to an upstream. */
export interface FederationLink {
  /** Short id, with `node` it addresses the link for a restart. */
  id: string;
  node: string;
  vhost: string;
  /** The upstream parameter's name. */
  upstream: string;
  type: 'exchange' | 'queue';
  /** The local federated exchange (exchange links) and the upstream's exchange. */
  exchange?: string;
  upstream_exchange?: string;
  /** The local federated queue (queue links) and the upstream's queue. */
  queue?: string;
  upstream_queue?: string;
  status: 'starting' | 'running' | 'error' | 'shutdown' | (string & {});
  /** Why the link is in `error`, e.g. `unknown_host`. */
  error?: string;
  /** The upstream URI without credentials. */
  uri?: string;
  timestamp?: string;
  local_connection?: string;
}

/** Entry of `/api/shovels` (status, not definition). */
export interface ShovelStatus {
  name: string;
  vhost: string;
  type: 'dynamic' | 'static';
  state: 'starting' | 'running' | 'terminated' | (string & {});
  node?: string;
  timestamp?: string;
  /** Present when terminated. Free-form text or an Erlang term rendered as string. */
  reason?: string;
  blocked_status?: string;
  src_uri?: string;
  src_protocol?: string;
  src_queue?: string;
  src_exchange?: string;
  src_exchange_key?: string;
  src_address?: string;
  dest_uri?: string;
  dest_protocol?: string;
  dest_queue?: string;
  dest_exchange?: string;
  dest_exchange_key?: string;
  dest_address?: string;
  forwarded?: number;
  pending?: number;
  remaining?: number | 'unlimited';
  remaining_unacked?: number | 'unlimited';
}

export interface Definitions {
  rabbit_version?: string;
  rabbitmq_version?: string;
  users?: unknown[];
  vhosts?: Array<Pick<Vhost, 'name'> & Record<string, unknown>>;
  permissions?: Permission[];
  parameters?: RuntimeParameter[];
  global_parameters?: Array<{ name: string; value: unknown }>;
  policies?: Policy[];
  queues?: Array<Pick<Queue, 'name' | 'vhost' | 'durable' | 'auto_delete' | 'arguments'>>;
  /** RabbitMQ 4.2+ leaves `internal` out (and internal exchanges themselves). */
  exchanges?: Array<
    Pick<Exchange, 'name' | 'vhost' | 'type' | 'durable' | 'auto_delete' | 'arguments'> &
      Partial<Pick<Exchange, 'internal'>>
  >;
  bindings?: Array<Omit<Binding, 'properties_key'>>;
}

/** Envelope returned when `page` is passed to a list endpoint. */
export interface Page<TItem> {
  items: TItem[];
  page: number;
  page_count: number;
  page_size: number;
  item_count: number;
  filtered_count: number;
  total_count: number;
}

// ------------------------------------------------------------------ messages

/** AMQP 0-9-1 basic properties as the Management API reads and writes them. */
export interface MessageProperties {
  content_type?: string;
  content_encoding?: string;
  /** 1 = transient, 2 = persistent. */
  delivery_mode?: 1 | 2;
  priority?: number;
  correlation_id?: string;
  reply_to?: string;
  /** Per-message TTL in milliseconds, as a string. */
  expiration?: string;
  message_id?: string;
  /** Seconds since the epoch. */
  timestamp?: number;
  type?: string;
  user_id?: string;
  app_id?: string;
  headers?: Record<string, unknown>;
}

export type PayloadEncoding = 'string' | 'base64';

/** Body of `POST /api/exchanges/{vhost}/{name}/publish`. */
export interface PublishBody {
  properties: MessageProperties;
  routing_key: string;
  payload: string;
  payload_encoding: PayloadEncoding;
}

/** How `POST /api/queues/{vhost}/{name}/get` settles the messages it fetched. */
export type GetAckMode =
  'ack_requeue_true' | 'ack_requeue_false' | 'reject_requeue_true' | 'reject_requeue_false';

/** Body of `POST /api/queues/{vhost}/{name}/get`. */
export interface GetBody {
  count: number;
  ackmode: GetAckMode;
  /** `auto` returns UTF-8 text as a string and anything else as base64. */
  encoding: 'auto' | 'base64';
  /** Payload bytes to return per message; the rest is cut off. */
  truncate?: number;
}

/** One message returned by the get endpoint. */
export interface GotMessage {
  payload_bytes: number;
  redelivered: boolean;
  exchange: string;
  routing_key: string;
  /** Messages left in the queue after this one was fetched. */
  message_count: number;
  properties: MessageProperties | [];
  payload: string;
  payload_encoding: PayloadEncoding;
}
