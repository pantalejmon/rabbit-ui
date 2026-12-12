import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import type { PrometheusServerConfig } from '../../platform/config/config.dto.js';

/** How the Prometheus server is signed in to, without the secret. */
export function prometheusServerAuth(
  prometheusServer: PrometheusServerConfig,
): NonNullable<ConnectionSummary['prometheusServer']>['auth'] {
  if (prometheusServer.token) {
    return { type: 'bearer' };
  }
  return prometheusServer.username
    ? { type: 'basic', username: prometheusServer.username }
    : { type: 'none' };
}
