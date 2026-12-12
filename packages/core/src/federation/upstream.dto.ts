import type { AckMode } from '../shovels/form.dto.js';

/** Raw value of a `federation-upstream` runtime parameter. */
export type UpstreamValue = Record<string, unknown>;

/**
 * An upstream as the editor shows it (docs/federation.md#upstreams). Unset numbers are left out
 * of the parameter, so the broker's defaults apply.
 */
export interface UpstreamForm {
  name: string;
  vhost: string;
  /** Several URIs = failover list. */
  uris: string[];
  /** Upstream exchange to federate from; empty = the same name as the federated exchange. */
  exchange: string;
  /** Upstream queue to federate from; empty = the same name as the federated queue. */
  queue: string;
  ackMode: AckMode;
  prefetchCount?: number | undefined;
  /** Seconds between reconnect attempts. */
  reconnectDelay?: number | undefined;
  /** Exchanges only: how many federation links a message may cross. */
  maxHops?: number | undefined;
  /** Exchanges only: ms the upstream's internal queue lives without its link. */
  expires?: number | undefined;
  /** Exchanges only: ms messages wait in the upstream's internal queue. */
  messageTtl?: number | undefined;
  trustUserId: boolean;
  /** Keys rabbit-ui does not model – preserved verbatim on save. */
  extra: UpstreamValue;
}
