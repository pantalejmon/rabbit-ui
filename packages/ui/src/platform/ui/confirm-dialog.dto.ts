import type { ManagedObject } from '@rabbit-ui/core/kubernetes/topology-operator.dto';
import type { ReactNode } from 'react';

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  /** The user must type this (the object name) – used on production connections. */
  typeToConfirm?: string | undefined;
  danger?: boolean;
  /** The object is declared in Kubernetes: the change may be undone by its operator. */
  managedBy?: ManagedObject | undefined;
}
