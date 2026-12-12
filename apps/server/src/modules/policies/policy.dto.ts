import type { Policy } from '@rabbit-ui/core/management/resources.dto';

export type PolicyDraft = Omit<Policy, 'name' | 'vhost'>;

export interface PolicyList {
  policies: Policy[];
  operatorPolicies: Policy[];
  /** Listing operator policies needs more than the `policymaker` tag on some versions. */
  operatorAvailable: boolean;
}
