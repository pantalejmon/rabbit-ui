import type { Policy } from '@rabbit-ui/core/management/resources.dto';

export interface PolicyList {
  policies: Policy[];
  operatorPolicies: Policy[];
  operatorAvailable: boolean;
}

export type PolicyDraft = Omit<Policy, 'name' | 'vhost'>;
