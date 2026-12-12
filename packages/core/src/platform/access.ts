/**
 * Who may do what in rabbit-ui (docs/configuration.md#access-control). Roles are ordered: each
 * one may do everything the ones before it may. The broker's own permissions apply on top.
 */
export const ROLES = ['viewer', 'operator', 'editor', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/**
 * The least role each guarded action needs. Everything not listed is a read and open to every
 * role. Operators work with messages, shovels and federation, editors change the topology and
 * its policies, admins manage connections and definitions (which hold every user's password
 * hash) and read the audit log.
 */
export const ACTION_ROLE = {
  'message.publish': 'operator',
  'message.peek': 'operator', // requeued messages come back redelivered and possibly reordered
  'message.consume': 'operator',
  'message.move': 'operator',
  'message.tail': 'operator', // declares a queue and binds it
  'queue.purge': 'operator',
  'shovel.save': 'operator',
  'shovel.delete': 'operator',
  'shovel.restart': 'operator',
  'shovel.check': 'operator', // opens connections from the rabbit-ui server
  'federation.upstream.save': 'operator',
  'federation.upstream.delete': 'operator',
  'federation.set.save': 'operator',
  'federation.set.delete': 'operator',
  'federation.link.restart': 'operator',
  'exchange.create': 'editor',
  'exchange.delete': 'editor',
  'queue.create': 'editor',
  'queue.delete': 'editor',
  'binding.create': 'editor',
  'binding.delete': 'editor',
  'policy.set': 'editor',
  'policy.delete': 'editor',
  'operator-policy.set': 'editor',
  'operator-policy.delete': 'editor',
  'definitions.export': 'admin',
  'definitions.import': 'admin',
  'connection.edit': 'admin',
  'audit.read': 'admin',
} as const satisfies Record<string, Role>;

export type GuardedAction = keyof typeof ACTION_ROLE;

export function roleRank(role: Role): number {
  return ROLES.indexOf(role);
}

export function allows(role: Role, action: GuardedAction): boolean {
  return roleRank(role) >= roleRank(ACTION_ROLE[action]);
}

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

/** Without an `access` section everyone who may sign in may do everything – as before roles. */
export const OPEN_ACCESS: AccessPolicy = { defaultRole: 'admin', rules: [] };

export interface AccessSubject {
  name: string;
  groups?: readonly string[] | undefined;
}

function names(rule: AccessRule, subject: AccessSubject): boolean {
  return (
    (rule.users?.includes(subject.name) ?? false) ||
    (rule.groups?.some((group) => subject.groups?.includes(group)) ?? false)
  );
}

/**
 * The highest role any matching rule grants, never below `defaultRole`. Without `connId` only
 * rules for all connections count – that is the role for what belongs to no connection.
 */
export function roleFor(policy: AccessPolicy, subject: AccessSubject, connId?: string): Role {
  let best = policy.defaultRole;
  for (const rule of policy.rules) {
    const onConnection =
      rule.connections === undefined || (connId !== undefined && rule.connections.includes(connId));
    if (onConnection && names(rule, subject) && roleRank(rule.role) > roleRank(best)) {
      best = rule.role;
    }
  }
  return best;
}
