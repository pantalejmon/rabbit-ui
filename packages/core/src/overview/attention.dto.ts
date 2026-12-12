export interface PilingQueue {
  vhost: string;
  name: string;
  ready: number;
}

export interface DownQueue {
  vhost: string;
  name: string;
  state: string;
}

export interface FailedShovel {
  vhost: string;
  name: string;
  reason?: string;
}

export interface FailedLink {
  vhost: string;
  upstream: string;
  /** The federated exchange or queue. */
  object: string;
  status: string;
  error?: string;
}

/** What on a broker someone should look at – `GET /api/connections/:id/attention`. */
export interface Attention {
  /** Ready messages and no consumer to take them – streams excluded, they keep messages anyway. */
  piling: Listed<PilingQueue>;
  down: Listed<DownQueue>;
  shovels: Listed<FailedShovel>;
  /** `undefined` when the broker has no federation management (404) or the user may not see it. */
  federation?: Listed<FailedLink>;
}

export interface Listed<TItem> {
  items: TItem[];
  total: number;
}
