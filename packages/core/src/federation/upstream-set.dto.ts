/** One entry of a `federation-upstream-set` parameter: an upstream and per-set overrides. */
export interface UpstreamSetMember {
  upstream: string;
  /** Overrides the upstream's exchange or queue for this set; empty = no override. */
  exchange: string;
  queue: string;
  /** Other overrides rabbit-ui does not model – preserved verbatim on save. */
  extra: Record<string, unknown>;
}

export interface UpstreamSetForm {
  name: string;
  vhost: string;
  members: UpstreamSetMember[];
}
