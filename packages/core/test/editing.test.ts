import { describe, expect, it } from 'vitest';
import { diffDefinitions, selectDefinitions } from '../src/definitions/diff.logic.js';
import { validateExchange, validateQueue } from '../src/topology/object-validation.logic.js';

const validate = (overrides: Partial<Parameters<typeof validateQueue>[0]>) =>
  validateQueue({
    name: 'q',
    type: 'classic',
    durable: true,
    autoDelete: false,
    arguments: {},
    ...overrides,
  });
const errs = (issues: Array<{ severity: string; message: string }>) =>
  issues.filter((issue) => issue.severity === 'error').map((issue) => issue.message);

describe('validateQueue', () => {
  it('rejects reserved names and type-incompatible settings', () => {
    expect(errs(validate({ name: 'amq.mine' }))).toEqual([expect.stringMatching(/reserved/)]);
    expect(errs(validate({ type: 'quorum', durable: false }))).toEqual([
      expect.stringMatching(/always durable/),
    ]);
    expect(errs(validate({ type: 'stream', arguments: { 'x-max-priority': 5 } }))).toEqual([
      expect.stringMatching(/not supported by stream/),
    ]);
    expect(
      errs(validate({ type: 'quorum', arguments: { 'x-overflow': 'reject-publish-dlx' } })),
    ).toHaveLength(1);
    expect(errs(validate({ type: 'stream', arguments: { 'x-max-age': '7 days' } }))).toEqual([
      expect.stringMatching(/unit/),
    ]);
  });
  it('warns about deprecated transient queues and explains quorum defaults', () => {
    expect(
      validate({ durable: false }).some(
        (editIssue) => editIssue.severity === 'warning' && /deprecated/.test(editIssue.message),
      ),
    ).toBe(true);
    expect(
      validate({ type: 'quorum' }).some((editIssue) => /default of 20/.test(editIssue.message)),
    ).toBe(true);
  });
  it('accepts a sensible stream', () =>
    expect(errs(validate({ type: 'stream', arguments: { 'x-max-age': '7D' } }))).toEqual([]));
});

describe('validateExchange', () => {
  it('needs x-delayed-type for delayed exchanges', () => {
    expect(
      errs(
        validateExchange({
          name: 'd',
          type: 'x-delayed-message',
          durable: true,
          autoDelete: false,
          internal: false,
          arguments: {},
        }),
      ),
    ).toHaveLength(1);
  });
});

describe('diffDefinitions', () => {
  const current = {
    queues: [
      {
        name: 'a',
        vhost: 'v',
        durable: true,
        auto_delete: false,
        arguments: { 'x-queue-type': 'quorum' },
      },
    ],
    policies: [
      {
        name: 'p',
        vhost: 'v',
        pattern: '^a',
        'apply-to': 'queues',
        priority: 0,
        definition: { 'max-length': 10 },
      },
    ],
  };
  const incoming = {
    queues: [
      {
        name: 'a',
        vhost: 'v',
        durable: true,
        auto_delete: false,
        arguments: { 'x-queue-type': 'classic' },
      },
      { name: 'b', vhost: 'v', durable: true, auto_delete: false, arguments: {} },
    ],
    policies: [
      {
        name: 'p',
        vhost: 'v',
        pattern: '^a',
        'apply-to': 'queues',
        priority: 0,
        definition: { 'max-length': 10 },
      },
    ],
    bindings: [
      {
        source: 'x',
        vhost: 'v',
        destination: 'b',
        destination_type: 'queue' as const,
        routing_key: 'k',
        arguments: {},
      },
    ],
  };
  const diff = diffDefinitions(incoming, current);
  it('classifies create / same / conflict', () => {
    expect(diff.map((diffItem) => [diffItem.kind, diffItem.label, diffItem.status])).toEqual([
      ['queue', 'a · v', 'conflict'],
      ['queue', 'b · v', 'create'],
      ['binding', 'x → b [k] · v', 'create'],
      ['policy', 'p · v', 'same'],
    ]);
  });
  it('selects a subset for import', () => {
    const picked = selectDefinitions(
      incoming,
      new Set(
        diff
          .filter((diffItem) => diffItem.status === 'create')
          .map((diffItem) => `${diffItem.kind}:${diffItem.key}`),
      ),
    );
    expect(picked.queues?.map((queue) => queue.name)).toEqual(['b']);
    expect(picked.bindings).toHaveLength(1);
    expect(picked.policies).toBeUndefined();
  });
  it('reads an exchange without internal, as RabbitMQ 4.2+ exports it, as not internal', () => {
    const exchange = {
      name: 'x',
      vhost: 'v',
      type: 'topic',
      durable: true,
      auto_delete: false,
      arguments: {},
    };
    const status = (internal: boolean) =>
      diffDefinitions({ exchanges: [{ ...exchange, internal }] }, { exchanges: [exchange] })[0]
        ?.status;
    expect(status(false)).toBe('same');
    expect(status(true)).toBe('conflict');
  });
});
