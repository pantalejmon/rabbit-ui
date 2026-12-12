import type { EnvironmentTag } from '@rabbit-ui/core/connections/contract.dto';

export type AuthType = 'basic' | 'bearer' | 'none';

/** Where the graph's counts and rates come from (docs/topology.md#prometheus). */
export type StatsSourceType = 'management' | 'nodes' | 'server';

export interface ConnectionForm {
  name: string;
  managementUrl: string;
  amqpUrl: string;
  statsSource: StatsSourceType;
  /** One URL per line (commas work too). */
  prometheusUrls: string;
  prometheusServerUrl: string;
  prometheusSelector: string;
  prometheusAuthType: AuthType;
  prometheusUsername: string;
  /** Password or token of the Prometheus server; empty keeps the stored one when editing. */
  prometheusSecret: string;
  environment: EnvironmentTag;
  readOnly: boolean;
  authType: AuthType;
  username: string;
  /** Password or token; empty keeps the stored secret when editing. */
  secret: string;
  insecureSkipVerify: boolean;
  caFile: string;
}
