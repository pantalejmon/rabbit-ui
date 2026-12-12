import type { FederationLink, Policy, RuntimeParameter } from '../management/resources.js';
import { redactUriFields } from '../shovels/amqp-uri.js';
import { ALL_UPSTREAMS, setUpstreams } from './upstream-set.js';
import { UPSTREAM_URI_KEYS, type UpstreamValue } from './upstream.js';

const UPSTREAM_KEY = 'federation-upstream';
const SET_KEY = 'federation-upstream-set';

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

function definitionString(policy: Policy, key: string): string | undefined {
  const value = policy.definition[key];
  return typeof value === 'string' ? value : undefined;
}

function use(policy: Policy, viaSet?: string): PolicyUse {
  return {
    name: policy.name,
    pattern: policy.pattern,
    applyTo: policy['apply-to'],
    ...(viaSet !== undefined && { viaSet }),
  };
}

const byVhostAndName = (
  left: { vhost: string; name: string },
  right: { vhost: string; name: string },
) => left.vhost.localeCompare(right.vhost) || left.name.localeCompare(right.name);

/**
 * Upstreams and sets with what uses them: the sets that list an upstream, the policies that
 * federate from it (also through a set or `all`) and its running links. Everything is per vhost.
 */
export function federationOverview(input: FederationOverviewInput): {
  upstreams: UpstreamRow[];
  sets: UpstreamSetRow[];
} {
  const upstreamNames = (vhost: string) =>
    input.upstreams.filter((upstream) => upstream.vhost === vhost).map((upstream) => upstream.name);
  const membersOf = (vhost: string, setName: string): string[] => {
    const set = input.sets.find((set) => set.vhost === vhost && set.name === setName);
    if (setName !== ALL_UPSTREAMS && !set) {
      return [];
    }
    return setUpstreams(setName, set?.value, upstreamNames(vhost));
  };

  const upstreams = input.upstreams.map((upstream): UpstreamRow => {
    const policies = input.policies
      .filter((policy) => policy.vhost === upstream.vhost)
      .flatMap((policy) => {
        if (definitionString(policy, UPSTREAM_KEY) === upstream.name) {
          return [use(policy)];
        }
        const set = definitionString(policy, SET_KEY);
        return set !== undefined && membersOf(upstream.vhost, set).includes(upstream.name)
          ? [use(policy, set)]
          : [];
      });
    return {
      name: upstream.name,
      vhost: upstream.vhost,
      definition: redactUriFields(upstream.value, UPSTREAM_URI_KEYS),
      sets: input.sets
        .filter(
          (set) =>
            set.vhost === upstream.vhost && membersOf(set.vhost, set.name).includes(upstream.name),
        )
        .map((set) => set.name),
      policies,
      links: input.links.filter(
        (link) => link.vhost === upstream.vhost && link.upstream === upstream.name,
      ),
    };
  });

  const sets = input.sets.map((set): UpstreamSetRow => {
    const members = setUpstreams(set.name, set.value, []);
    const existing = upstreamNames(set.vhost);
    return {
      name: set.name,
      vhost: set.vhost,
      definition: Array.isArray(set.value) ? (set.value as Record<string, unknown>[]) : [],
      missing: members.filter((member) => !existing.includes(member)),
      policies: input.policies
        .filter(
          (policy) => policy.vhost === set.vhost && definitionString(policy, SET_KEY) === set.name,
        )
        .map((policy) => use(policy)),
    };
  });

  return { upstreams: upstreams.sort(byVhostAndName), sets: sets.sort(byVhostAndName) };
}
