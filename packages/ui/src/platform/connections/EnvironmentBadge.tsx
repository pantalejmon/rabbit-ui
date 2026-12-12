import type { CSSProperties } from 'react';
import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { Badge } from '@platform/ui/Badge';
import { ENVIRONMENT_LABEL, envColor } from './environment.logic';
import type { JSX } from 'react';

export function EnvironmentBadge({
  connection,
}: {
  connection: Pick<ConnectionSummary, 'environment' | 'color'>;
}): JSX.Element {
  return (
    <Badge
      className="badge--env"
      style={{ '--env-color': envColor(connection.environment, connection.color) } as CSSProperties}
    >
      {ENVIRONMENT_LABEL[connection.environment]}
    </Badge>
  );
}
