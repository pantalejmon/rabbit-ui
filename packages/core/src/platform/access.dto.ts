import type { ACTION_ROLE, ROLES } from './access.logic.js';

export type Role = (typeof ROLES)[number];

export type GuardedAction = keyof typeof ACTION_ROLE;

/** Grants `role` to the listed users and group members, on the listed connections or on all. */
export interface AccessRule {
  role: Role;
  users?: readonly string[];
  groups?: readonly string[];
  connections?: readonly string[];
}

export interface AccessPolicy {
  /** The role of anyone no rule names. */
  defaultRole: Role;
  rules: readonly AccessRule[];
}

export interface AccessSubject {
  name: string;
  groups?: readonly string[] | undefined;
}
