import type { ConnectionInput } from '@rabbit-ui/core/connections/contract.dto';
import type { ConnectionConfig } from '../../platform/config/config.dto.js';
import { prometheusServerAuth } from './connection-summary.logic.js';
import { withoutCredentials } from './connection-url.util.js';

/**
 * A connection as it goes into an export file: no password, token or URL credentials, and no
 * client certificate – its key file is a path on this machine that the browser never sees.
 */
export function portableConnection(connection: ConnectionConfig): ConnectionInput {
  const auth: ConnectionInput['auth'] = connection.token
    ? { type: 'bearer' }
    : connection.username
      ? { type: 'basic', username: connection.username }
      : { type: 'none' };
  const tls = connection.tls && {
    ...(connection.tls.caFile !== undefined && { caFile: connection.tls.caFile }),
    ...(connection.tls.insecureSkipVerify !== undefined && {
      insecureSkipVerify: connection.tls.insecureSkipVerify,
    }),
  };
  return {
    id: connection.id,
    name: connection.name,
    managementUrl: withoutCredentials(connection.managementUrl),
    ...(connection.amqpUrl !== undefined && { amqpUrl: withoutCredentials(connection.amqpUrl) }),
    ...(connection.prometheusUrls !== undefined && { prometheusUrls: connection.prometheusUrls }),
    ...(connection.prometheusServer !== undefined && {
      prometheusServer: {
        url: connection.prometheusServer.url,
        selector: connection.prometheusServer.selector,
        auth: prometheusServerAuth(connection.prometheusServer),
      },
    }),
    environment: connection.environment,
    ...(connection.color !== undefined && { color: connection.color }),
    readOnly: connection.readOnly,
    auth,
    ...(tls && Object.keys(tls).length > 0 && { tls }),
  };
}
