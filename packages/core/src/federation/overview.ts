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

function definitionString(p: Policy, key: string): string | undefined {
  const v = p.definition[key];
  return typeof v === 'string' ? v : undefined;
}

function use(p: Policy, viaSet?: string): PolicyUse {
  return {
    name: p.name,
    pattern: p.pattern,
    applyTo: p['apply-to'],
    ...(viaSet !== undefined && { viaSet }),
  };
}

const byVhostAndName = (a: { vhost: string; name: string }, b: { vhost: string; name: string }) =>
  a.vhost.localeCompare(b.vhost) || a.name.localeCompare(b.name);

/**
 * Upstreams and sets with what uses them: the sets that list an upstream, the policies that
 * federate from it (also through a set or `all`) and its running links. Everything is per vhost.
 */
export function federationOverview(input: FederationOverviewInput): {
  upstreams: UpstreamRow[];
  sets: UpstreamSetRow[];
} {
  const upstreamNames = (vhost: string) =>
    input.upstreams.filter((u) => u.vhost === vhost).map((u) => u.name);
  const membersOf = (vhost: string, setName: string): string[] => {
    const set = input.sets.find((s) => s.vhost === vhost && s.name === setName);
    if (setName !== ALL_UPSTREAMS && !set) {
      return [];
    }
    return setUpstreams(setName, set?.value, upstreamNames(vhost));
  };

  const upstreams = input.upstreams.map((u): UpstreamRow => {
    const policies = input.policies
      .filter((p) => p.vhost === u.vhost)
      .flatMap((p) => {
        if (definitionString(p, UPSTREAM_KEY) === u.name) {
          return [use(p)];
        }
        const set = definitionString(p, SET_KEY);
        return set !== undefined && membersOf(u.vhost, set).includes(u.name) ? [use(p, set)] : [];
      });
    return {
      name: u.name,
      vhost: u.vhost,
      definition: redactUriFields(u.value, UPSTREAM_URI_KEYS),
      sets: input.sets
        .filter((s) => s.vhost === u.vhost && membersOf(s.vhost, s.name).includes(u.name))
        .map((s) => s.name),
      policies,
      links: input.links.filter((l) => l.vhost === u.vhost && l.upstream === u.name),
    };
  });

  const sets = input.sets.map((s): UpstreamSetRow => {
    const members = setUpstreams(s.name, s.value, []);
    const existing = upstreamNames(s.vhost);
    return {
      name: s.name,
      vhost: s.vhost,
      definition: Array.isArray(s.value) ? (s.value as Record<string, unknown>[]) : [],
      missing: members.filter((m) => !existing.includes(m)),
      policies: input.policies
        .filter((p) => p.vhost === s.vhost && definitionString(p, SET_KEY) === s.name)
        .map((p) => use(p)),
    };
  });

  return { upstreams: upstreams.sort(byVhostAndName), sets: sets.sort(byVhostAndName) };
}
