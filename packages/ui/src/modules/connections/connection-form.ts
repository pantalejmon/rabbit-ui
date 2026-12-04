import type {
  ConnectionInput,
  ConnectionSummary,
  EnvironmentTag,
} from '@rabbit-ui/core/connections/contract';

export type AuthType = 'basic' | 'bearer' | 'none';

export const AUTH_LABEL: Record<AuthType, string> = {
  basic: 'Username and password',
  bearer: 'OAuth 2 token',
  none: 'None',
};

export interface ConnectionForm {
  name: string;
  managementUrl: string;
  amqpUrl: string;
  /** One URL per line (commas work too). */
  prometheusUrls: string;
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

export function connectionForm(existing: ConnectionSummary | undefined): ConnectionForm {
  return {
    name: existing?.name ?? '',
    managementUrl: existing?.managementUrl ?? DEFAULT_MANAGEMENT_URL,
    amqpUrl: existing?.amqpUrl ?? '',
    prometheusUrls: existing?.prometheusUrls?.join('\n') ?? '',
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
    prometheusUrls: urlList(form.prometheusUrls),
    environment: form.environment,
    readOnly: form.readOnly,
    auth: authOf(form),
    ...(tls ? { tls } : {}),
  };
}

/** The URLs in a field holding one per line or separated by commas. */
export function urlList(text: string): string[] {
  return text.split(/[\s,]+/).filter((u) => u !== '');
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
