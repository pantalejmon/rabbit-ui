import type { FederationLink, Policy, RuntimeParameter } from '../management/resources.dto.js';
import type { UpstreamValue } from './upstream.dto.js';

/** A policy that federates something from an upstream, directly or through a set. */
export interface PolicyUse {
  name: string;
  pattern: string;
  applyTo: string;
  /** The set that brings the upstream in; missing when the policy names the upstream itself. */
  viaSet?: string;
}

export interface UpstreamRow {
  name: string;
  vhost: string;
  /** The parameter value with `***` instead of passwords. */
  definition: UpstreamValue;
  /** Sets that list it (not counting the implicit `all`). */
  sets: string[];
  policies: PolicyUse[];
  links: FederationLink[];
}

export interface UpstreamSetRow {
  name: string;
  vhost: string;
  definition: Record<string, unknown>[];
  /** Members naming an upstream that does not exist in the vhost. */
  missing: string[];
  policies: PolicyUse[];
}

export interface FederationOverviewInput {
  upstreams: readonly RuntimeParameter<UpstreamValue>[];
  sets: readonly RuntimeParameter<unknown>[];
  links: readonly FederationLink[];
  policies: readonly Policy[];
}
