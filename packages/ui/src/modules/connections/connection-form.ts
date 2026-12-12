import type {
  ConnectionInput,
  ConnectionSummary,
  EnvironmentTag,
} from '@rabbit-ui/core/connections/contract.dto';

export type AuthType = 'basic' | 'bearer' | 'none';

export const AUTH_LABEL: Record<AuthType, string> = {
  basic: 'Username and password',
  bearer: 'OAuth 2 token',
  none: 'None',
};

/** Where the graph's counts and rates come from (docs/topology.md#prometheus). */
export type StatsSourceType = 'management' | 'nodes' | 'server';

export const STATS_SOURCE_LABEL: Record<StatsSourceType, string> = {
  management: 'Management API',
  nodes: 'Prometheus endpoints',
  server: 'Prometheus server',
};

export const PROMETHEUS_AUTH_LABEL: Record<AuthType, string> = {
  basic: 'Username and password',
  bearer: 'Bearer token',
  none: 'None',
};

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

const DEFAULT_MANAGEMENT_URL = 'http://localhost:15672';

function statsSourceOf(existing: ConnectionSummary | undefined): StatsSourceType {
  if (existing?.prometheusServer) {
    return 'server';
  }
  return existing?.prometheusUrls?.length ? 'nodes' : 'management';
}

export function connectionForm(existing: ConnectionSummary | undefined): ConnectionForm {
  const server = existing?.prometheusServer;
  return {
    name: existing?.name ?? '',
    managementUrl: existing?.managementUrl ?? DEFAULT_MANAGEMENT_URL,
    amqpUrl: existing?.amqpUrl ?? '',
    statsSource: statsSourceOf(existing),
    prometheusUrls: existing?.prometheusUrls?.join('\n') ?? '',
    prometheusServerUrl: server?.url ?? '',
    prometheusSelector: server?.selector ?? '',
    prometheusAuthType: server?.auth.type ?? 'none',
    prometheusUsername: server?.auth.type === 'basic' ? server.auth.username : '',
    prometheusSecret: '',
    environment: existing?.environment ?? 'dev',
    readOnly: existing?.readOnly ?? false,
    authType: existing?.auth.type ?? 'basic',
    username: existing?.auth.type === 'basic' ? existing.auth.username : '',
    secret: '',
    insecureSkipVerify: existing?.tls?.insecureSkipVerify ?? false,
    caFile: existing?.tls?.caFile ?? '',
  };
}

export function connectionInput(
  form: ConnectionForm,
  existingId: string | undefined,
): ConnectionInput {
  const tls =
    form.insecureSkipVerify || form.caFile
      ? {
          insecureSkipVerify: form.insecureSkipVerify,
          ...(form.caFile ? { caFile: form.caFile } : {}),
        }
      : undefined;
  return {
    ...(existingId ? { id: existingId } : {}),
    name: form.name,
    managementUrl: form.managementUrl,
    ...(form.amqpUrl ? { amqpUrl: form.amqpUrl } : {}),
    prometheusUrls: form.statsSource === 'nodes' ? urlList(form.prometheusUrls) : [],
    ...(form.statsSource === 'server' && { prometheusServer: prometheusServerOf(form) }),
    environment: form.environment,
    readOnly: form.readOnly,
    auth: authOf(form),
    ...(tls ? { tls } : {}),
  };
}

/** The URLs in a field holding one per line or separated by commas. */
export function urlList(text: string): string[] {
  return text.split(/[\s,]+/).filter((url) => url !== '');
}

function authOf(form: ConnectionForm): ConnectionInput['auth'] {
  if (form.authType === 'basic') {
    return {
      type: 'basic',
      username: form.username,
      ...(form.secret ? { password: form.secret } : {}),
    };
  }
  if (form.authType === 'bearer') {
    return { type: 'bearer', ...(form.secret ? { token: form.secret } : {}) };
  }
  return { type: 'none' };
}

function prometheusServerOf(
  form: ConnectionForm,
): NonNullable<ConnectionInput['prometheusServer']> {
  const secret = form.prometheusSecret;
  const auth: NonNullable<ConnectionInput['prometheusServer']>['auth'] =
    form.prometheusAuthType === 'basic'
      ? { type: 'basic', username: form.prometheusUsername, ...(secret && { password: secret }) }
      : form.prometheusAuthType === 'bearer'
        ? { type: 'bearer', ...(secret && { token: secret }) }
        : { type: 'none' };
  return { url: form.prometheusServerUrl, selector: form.prometheusSelector, auth };
}
