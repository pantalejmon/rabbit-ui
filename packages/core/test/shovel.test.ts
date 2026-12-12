import { describe, expect, it } from 'vitest';
import {
  buildAmqpUri,
  checkAmqpUri,
  parseAmqpUri,
  redactAmqpUri,
} from '../src/shovels/amqp-uri.logic.js';
import {
  emptyShovelForm,
  shovelFormFromValue,
  shovelValueFromForm,
} from '../src/shovels/form.logic.js';
import { explainShovelReason, failedEndpoint } from '../src/shovels/reasons.logic.js';
import { hasErrors } from '../src/platform/form-issue.logic.js';
import { validateShovel } from '../src/shovels/validation.logic.js';
import { mergeShovels, redactShovelValue, SHOVEL_URI_KEYS } from '../src/shovels/list.logic.js';
import { restoreMaskedPasswords } from '../src/shovels/secrets.logic.js';

describe('AMQP URIs', () => {
  it('parses all parts', () => {
    expect(
      parseAmqpUri(
        'amqps://us%40er:p%3Ass@mq.example.com:5671/my%2Fvhost?heartbeat=10&verify=verify_peer',
      ),
    ).toEqual({
      scheme: 'amqps',
      host: 'mq.example.com',
      port: 5671,
      vhost: 'my/vhost',
      username: 'us@er',
      password: 'p:ss',
      params: [
        ['heartbeat', '10'],
        ['verify', 'verify_peer'],
      ],
    });
  });

  it('distinguishes default vhost, empty vhost and %2F', () => {
    expect(parseAmqpUri('amqp://h').vhost).toBeUndefined();
    expect(parseAmqpUri('amqp://h/').vhost).toBe('');
    expect(parseAmqpUri('amqp://h/%2F').vhost).toBe('/');
  });

  it('handles local direct connections', () => {
    expect(parseAmqpUri('amqp://')).toMatchObject({ host: '', vhost: undefined });
    expect(parseAmqpUri('amqp:///shop')).toMatchObject({ host: '', vhost: 'shop' });
  });

  it('rejects malformed input with a helpful message', () => {
    expect(() => parseAmqpUri('http://x')).toThrow(/AMQP URI/);
    expect(() => parseAmqpUri('amqp://h/a/b')).toThrow(/%2F/);
    expect(() => parseAmqpUri('amqp://h:99999')).toThrow(/Port/);
  });

  it.each([
    'amqp://',
    'amqp:///shop',
    'amqp://h',
    'amqp://h/',
    'amqp://u:p@h:5672/%2F',
    "amqps://a%20b:p!'()@[::1]:5671/v?cacertfile=%2Fetc%2Fca.pem",
  ])('round-trips %s', (uri) => expect(buildAmqpUri(parseAmqpUri(uri))).toBe(uri));

  it('redacts passwords', () => {
    expect(redactAmqpUri('amqp://u:secret@h/v')).toBe('amqp://u:***@h/v');
    expect(redactAmqpUri('amqp://h')).toBe('amqp://h');
    expect(redactAmqpUri('garbage://u:secret@h')).toBe('garbage://u:***@h');
  });

  it('warns about the classic mistakes', () => {
    const msgs = (uri: string) =>
      checkAmqpUri(uri)
        .map((uriWarning) => uriWarning.message)
        .join(' | ');
    expect(msgs('amqp://u:p@h/')).toMatch(/EMPTY name/);
    expect(msgs('amqp://h')).toMatch(/No credentials/);
    expect(msgs('amqp://u:p@h:5671')).toMatch(/amqps/);
    expect(msgs('amqp://u:p@h?cacertfile=/x')).toMatch(/no effect/);
    expect(msgs('amqps://u:p@h?cacertfile=/x&verify=verify_peer')).toMatch(/broker node/);
    expect(msgs('amqp://u:p@h?heartbaet=1')).toMatch(/Unknown URI parameter "heartbaet"/);
    expect(checkAmqpUri('amqp:///shop')).toEqual([]);
  });
});

const fixture = {
  'src-protocol': 'amqp091',
  'src-uri': 'amqp:///shop',
  'src-queue': 'outbox.archive',
  'dest-protocol': 'amqp091',
  'dest-uri': 'amqp://admin:admin@rabbit-b:5672/archive',
  'dest-exchange': 'archive',
  'dest-add-forward-headers': true,
  'ack-mode': 'on-confirm',
  'src-delete-after': 'never',
  'x-custom': 1,
};

describe('shovel form', () => {
  it('round-trips a real definition, keeping unknown keys', () => {
    const form = shovelFormFromValue('outbox-to-archive', 'shop', fixture);
    expect(form.src).toMatchObject({
      target: 'queue',
      name: 'outbox.archive',
      uris: ['amqp:///shop'],
    });
    expect(form.dest).toMatchObject({
      target: 'exchange',
      name: 'archive',
      addForwardHeaders: true,
    });
    expect(form.extra).toEqual({ 'x-custom': 1 });
    const { 'src-delete-after': _never, ...expected } = fixture;
    expect(shovelValueFromForm(form)).toEqual(expected);
  });

  it('supports failover URI lists and "original" destination', () => {
    const form = shovelFormFromValue('x', '/', {
      'src-uri': ['amqp://a', 'amqp://b'],
      'src-queue': 'q',
      'dest-uri': 'amqp://c',
    });
    expect(form.src.uris).toEqual(['amqp://a', 'amqp://b']);
    expect(form.dest.target).toBe('original');
    expect(shovelValueFromForm(form)['src-uri']).toEqual(['amqp://a', 'amqp://b']);
  });

  it('validates required fields and loops', () => {
    expect(hasErrors(validateShovel(emptyShovelForm()))).toBe(true);
    const loop = shovelFormFromValue('l', '/', {
      'src-uri': 'amqp://',
      'src-queue': 'q',
      'dest-uri': 'amqp://',
      'dest-queue': 'q',
    });
    expect(validateShovel(loop).find((issue) => issue.severity === 'error')?.message).toMatch(
      /loop/,
    );
    const ok = shovelFormFromValue('outbox', 'shop', fixture);
    expect(hasErrors(validateShovel(ok))).toBe(false);
    const noAck = { ...ok, ackMode: 'no-ack' as const };
    expect(
      validateShovel(noAck).some(
        (issue) => issue.field === 'ackMode' && issue.severity === 'warning',
      ),
    ).toBe(true);
  });

  it('queue-length delete-after needs a queue', () => {
    const shovelForm = shovelFormFromValue('x', '/', {
      'src-uri': 'amqp://',
      'src-exchange': 'e',
      'src-delete-after': 'queue-length',
      'dest-uri': 'amqp://',
      'dest-queue': 'q',
    });
    expect(
      validateShovel(shovelForm).some(
        (issue) => issue.field === 'src.deleteAfter' && issue.severity === 'error',
      ),
    ).toBe(true);
  });
});

describe('secrets', () => {
  it('redacts and restores passwords', () => {
    const redacted = redactShovelValue(fixture);
    expect(redacted['dest-uri']).toBe('amqp://admin:***@rabbit-b:5672/archive');
    const { value, unresolved } = restoreMaskedPasswords(redacted, fixture, [], SHOVEL_URI_KEYS);
    expect(value['dest-uri']).toBe(fixture['dest-uri']);
    expect(unresolved).toEqual([]);
  });

  it('does not reuse a password for a different user or host', () => {
    const changed = {
      ...redactShovelValue(fixture),
      'dest-uri': 'amqp://other:***@rabbit-b:5672/archive',
    };
    expect(restoreMaskedPasswords(changed, fixture, [], SHOVEL_URI_KEYS).unresolved).toHaveLength(
      1,
    );
  });

  it('falls back to known credentials (saved connections)', () => {
    const value = { 'src-uri': 'amqp://', 'dest-uri': 'amqps://ops:***@mq.example.com/prod' };
    const restored = restoreMaskedPasswords(
      value,
      undefined,
      [{ host: 'mq.example.com', port: 5671, username: 'ops', password: 's3c' }],
      SHOVEL_URI_KEYS,
    );
    expect(restored.value['dest-uri']).toBe('amqps://ops:s3c@mq.example.com/prod');
  });
});

describe('mergeShovels', () => {
  it('marks defined shovels without status as pending and keeps static ones', () => {
    const rows = mergeShovels(
      [
        { name: 'a', vhost: 'v', value: fixture },
        { name: 'b', vhost: 'v', value: fixture },
      ],
      [
        { name: 'a', vhost: 'v', type: 'dynamic', state: 'running' },
        { name: 's', vhost: '/', type: 'static', state: 'running' },
      ],
    );
    expect(rows.map((row) => [row.name, row.state, row.type])).toEqual([
      ['s', 'running', 'static'],
      ['a', 'running', 'dynamic'],
      ['b', 'pending', 'dynamic'],
    ]);
    expect(String(rows[1]!.definition?.['dest-uri'])).toContain('***');
  });

  it('degrades when one list is unavailable', () => {
    expect(mergeShovels([{ name: 'a', vhost: 'v', value: fixture }], undefined)[0]!.state).toBe(
      'unknown',
    );
  });
});

describe('explainShovelReason', () => {
  it('explains the generic 4.x connection failure and names the side', () => {
    const reasonExplanation = explainShovelReason('failed to connect to destination')!;
    expect(reasonExplanation.title).toBe('Cannot connect (destination)');
    expect(reasonExplanation.hints.join(' ')).toMatch(/password/);
    expect(reasonExplanation.suggestCheck).toBe(true);
  });
  it('recognises Erlang terms from older versions', () => {
    expect(
      explainShovelReason('{auth_failure,"ACCESS_REFUSED - Login was refused"}')!.title,
    ).toMatch(/Authentication/);
    expect(explainShovelReason('{error,econnrefused}')!.title).toMatch(/refused/);
    expect(explainShovelReason('failed to set up topology')!.title).toMatch(/missing/);
  });
});

describe('failedEndpoint', () => {
  const definition = {
    'src-uri': 'amqp://',
    'dest-uri': ['amqps://u:***@mq.example.com:5671/shop', 'amqp://other'],
  };

  it("names host and port of the failing side's first URI", () => {
    expect(failedEndpoint(definition, 'destination')).toBe('mq.example.com:5671');
  });

  it('names nothing for a direct connection, an unnamed side or no definition', () => {
    expect(failedEndpoint(definition, 'source')).toBeUndefined();
    expect(failedEndpoint(definition, undefined)).toBeUndefined();
    expect(failedEndpoint(undefined, 'destination')).toBeUndefined();
  });

  it('names nothing for a URI it cannot read', () => {
    expect(failedEndpoint({ 'dest-uri': 'not a uri' }, 'destination')).toBeUndefined();
  });
});
