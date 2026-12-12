import { resourceLabel } from '@rabbit-ui/core/kubernetes/topology-operator.logic';
import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import { Badge } from '@platform/ui/Badge';
import { Notice } from '@platform/ui/Notice';
import type { JSX } from 'react';

/** Why changing an object the Messaging Topology Operator declares is a bad idea. */
export function ManagedNotice({ object }: { object: ManagedObject }): JSX.Element {
  return (
    <Notice tone="warn" title="Managed by Kubernetes">
      <p>
        Declared by the resource <b className="mono">{resourceLabel(object)}</b> of the Messaging
        Topology Operator, which puts back what the resource says. A change made here may not last –
        change the resource instead.
      </p>
    </Notice>
  );
}

/** Marks a row in a list of policies, shovels or upstreams. */
export function ManagedBadge({
  object,
}: {
  object: ManagedObject | undefined;
}): JSX.Element | null {
  return object ? (
    <Badge tone="info" title={`Declared by ${resourceLabel(object)}`}>
      Kubernetes
    </Badge>
  ) : null;
}
