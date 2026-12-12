import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';

export type CommandFormat = 'json' | 'rabbitmqctl' | 'curl';

export const COMMAND_FORMAT_LABEL: Record<CommandFormat, string> = {
  json: 'JSON',
  rabbitmqctl: 'rabbitmqctl',
  curl: 'curl',
};

const DEFAULT_MANAGEMENT_URL = 'http://localhost:15672';

function shellQuote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

/** The shovel definition as JSON or as a command that creates it. Passwords stay masked. */
export function shovelCommand(
  format: CommandFormat,
  name: string,
  vhost: string,
  value: Record<string, unknown>,
  connection: ConnectionSummary | undefined,
): string {
  if (format === 'json') {
    return JSON.stringify(value, null, 2);
  }
  if (format === 'rabbitmqctl') {
    return `rabbitmqctl set_parameter shovel ${shellQuote(name)} \\\n  ${shellQuote(JSON.stringify(value))} \\\n  -p ${shellQuote(vhost)}`;
  }
  const user = connection?.auth.type === 'basic' ? connection.auth.username : 'user';
  const base = (connection?.managementUrl ?? DEFAULT_MANAGEMENT_URL).replace(/\/$/, '');
  const url = `${base}/api/parameters/shovel/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`;
  return `curl -u ${user}:*** \\\n  -X PUT -H 'content-type: application/json' \\\n  ${url} \\\n  -d ${shellQuote(JSON.stringify({ value }))}`;
}
