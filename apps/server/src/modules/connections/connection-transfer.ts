import type { ConnectionInput } from '@rabbit-ui/core/connections/contract';
import type { ConnectionConfig } from '../../platform/config/config.js';
import { prometheusServerAuth } from './connection-registry.js';
import { withoutCredentials } from './connection-urls.js';

/**
 * A connection as it goes into an export file: no password, token or URL credentials, and no
 * client certificate – its key file is a path on this machine that the browser never sees.
 */
export function portableConnection(c: ConnectionConfig): ConnectionInput {
  const auth: ConnectionInput['auth'] = c.token
    ? { type: 'bearer' }
    : c.username
      ? { type: 'basic', username: c.username }
      : { type: 'none' };
  const tls = c.tls && {
    ...(c.tls.caFile !== undefined && { caFile: c.tls.caFile }),
    ...(c.tls.insecureSkipVerify !== undefined && {
      insecureSkipVerify: c.tls.insecureSkipVerify,
    }),
  };
  return {
    id: c.id,
    name: c.name,
    managementUrl: withoutCredentials(c.managementUrl),
    ...(c.amqpUrl !== undefined && { amqpUrl: withoutCredentials(c.amqpUrl) }),
    ...(c.prometheusUrls !== undefined && { prometheusUrls: c.prometheusUrls }),
    ...(c.prometheusServer !== undefined && {
      prometheusServer: {
        url: c.prometheusServer.url,
        selector: c.prometheusServer.selector,
        auth: prometheusServerAuth(c.prometheusServer),
      },
    }),
    environment: c.environment,
    ...(c.color !== undefined && { color: c.color }),
    readOnly: c.readOnly,
    auth,
    ...(tls && Object.keys(tls).length > 0 && { tls }),
  };
}
