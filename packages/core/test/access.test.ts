import { describe, expect, it } from 'vitest';
import { ACTION_ROLE, allows, OPEN_ACCESS, roleFor, ROLES } from '../src/platform/access.logic.js';
import type { AccessPolicy } from '../src/platform/access.dto.js';

const policy: AccessPolicy = {
  defaultRole: 'viewer',
  rules: [
    { role: 'admin', users: ['alice'] },
    { role: 'operator', groups: ['support'] },
    { role: 'editor', groups: ['platform'], connections: ['staging'] },
    { role: 'viewer', users: ['bob'], connections: ['prod'] },
  ],
};

describe('roleFor', () => {
  it('gives the default role to anyone no rule names', () => {
    expect(roleFor(policy, { name: 'mallory' }, 'prod')).toBe('viewer');
    expect(roleFor(policy, { name: 'mallory', groups: [] })).toBe('viewer');
  });

  it('matches users by name and others by group', () => {
    expect(roleFor(policy, { name: 'alice' }, 'prod')).toBe('admin');
    expect(roleFor(policy, { name: 'carol', groups: ['support'] }, 'prod')).toBe('operator');
  });

  it('applies connection-specific rules only on those connections', () => {
    const dave = { name: 'dave', groups: ['platform'] };
    expect(roleFor(policy, dave, 'staging')).toBe('editor');
    expect(roleFor(policy, dave, 'prod')).toBe('viewer');
    expect(roleFor(policy, dave)).toBe('viewer'); // no connection: only rules for all count
  });

  it('takes the highest role of all matching rules – a lower rule never takes rights away', () => {
    const erin = { name: 'erin', groups: ['support', 'platform'] };
    expect(roleFor(policy, erin, 'staging')).toBe('editor');
    expect(roleFor(policy, erin, 'prod')).toBe('operator');
    expect(roleFor({ ...policy, defaultRole: 'operator' }, { name: 'bob' }, 'prod')).toBe(
      'operator',
    );
  });

  it('lets everyone do everything without an access section', () => {
    expect(roleFor(OPEN_ACCESS, { name: 'anonymous' }, 'prod')).toBe('admin');
  });
});

describe('allows', () => {
  it('orders the roles: each may do what the ones before it may', () => {
    for (const action of Object.keys(ACTION_ROLE) as (keyof typeof ACTION_ROLE)[]) {
      const allowedBy = ROLES.filter((role) => allows(role, action));
      expect(allowedBy).toEqual(ROLES.slice(ROLES.indexOf(ACTION_ROLE[action])));
    }
  });

  it('keeps viewers to reads, messages to operators and topology to editors', () => {
    expect(allows('viewer', 'message.peek')).toBe(false);
    expect(allows('operator', 'message.publish')).toBe(true);
    expect(allows('operator', 'queue.delete')).toBe(false);
    expect(allows('editor', 'policy.set')).toBe(true);
    expect(allows('editor', 'definitions.import')).toBe(false);
    expect(allows('admin', 'connection.edit')).toBe(true);
  });
});
