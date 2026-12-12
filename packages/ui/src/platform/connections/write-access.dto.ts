import type { GuardedAction } from '@rabbit-ui/core/platform/access.dto';

export interface WriteAccess {
  writable: boolean;
  /** Why it is not possible – shown as a tooltip on disabled actions. */
  reason?: string;
  environment?: string;
}

export interface Access {
  /** A change on the connection: the role must allow it and nothing may be read-only. */
  write(action: GuardedAction): WriteAccess;
  /** A guarded read (definitions export): only the role counts. */
  read(action: GuardedAction): WriteAccess;
}
