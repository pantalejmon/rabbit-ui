import { describe, expect, it } from 'vitest';
import { deathReasonLabel, deathRecords } from '../src/messages/dead-letter.logic.js';
import {
  emptyDraft,
  rowsFromHeaders,
  toPublishBody,
  validateDraft,
} from '../src/messages/draft.logic.js';
import {
  base64ToBytes,
  bytesToBase64,
  hexDump,
  isBase64,
  payloadViews,
} from '../src/messages/payload.logic.js';
import {
  deliveryLimitOf,
  normaliseGotMessage,
  peekSideEffects,
  peekUnsupported,
} from '../src/messages/peek.logic.js';
import {
  parseTemplateFile,
  placeholders,
  renderBatch,
  renderDraft,
  renderText,
  templateFile,
  unknownPlaceholders,
} from '../src/messages/templates.logic.js';
import type { MessageDraft } from '../src/messages/draft.dto.js';
import type { RenderContext } from '../src/messages/templates.dto.js';

const draft = (patch: Partial<MessageDraft> = {}): MessageDraft => ({ ...emptyDraft(), ...patch });
const withProps = (props: Partial<MessageDraft['properties']>) =>
  draft({ properties: { ...emptyDraft().properties, ...props } });
const NOW = new Date('2026-12-03T10:00:00.000Z');
const ctx = (patch: Partial<RenderContext> = {}): RenderContext => {
  let counter = 0;
  return { seq: 1, now: NOW, uuid: () => `id-${++counter}`, variables: {}, ...patch };
};

describe('message draft validation', () => {
  it('accepts the empty draft', () => {
    expect(validateDraft(emptyDraft())).toEqual([]);
  });

  it('rejects invalid JSON only when the payload is meant as JSON', () => {
    expect(validateDraft(draft({ payload: '{nope', payloadFormat: 'json' }))[0]?.field).toBe(
      'payload',
    );
    expect(validateDraft(draft({ payload: '{nope', payloadFormat: 'text' }))).toEqual([]);
  });

  it('rejects a base64 payload with characters outside the alphabet', () => {
    expect(validateDraft(draft({ payload: 'aGk=', payloadFormat: 'base64' }))).toEqual([]);
    expect(validateDraft(draft({ payload: 'not base64!', payloadFormat: 'base64' }))).toHaveLength(
      1,
    );
  });

  it('bounds priority to one octet', () => {
    expect(validateDraft(withProps({ priority: '255' }))).toEqual([]);
    expect(validateDraft(withProps({ priority: '256' }))[0]?.field).toBe('properties.priority');
    expect(validateDraft(withProps({ priority: '-1' }))).toHaveLength(1);
  });

  it('wants the expiration as whole milliseconds', () => {
    expect(validateDraft(withProps({ expiration: '60000' }))).toEqual([]);
    expect(validateDraft(withProps({ expiration: '1.5' }))).toHaveLength(1);
  });

  it('reports empty, duplicate and mistyped headers', () => {
    const issues = validateDraft(
      draft({
        headers: [
          { key: '', type: 'string', value: 'x' },
          { key: 'a', type: 'number', value: 'ten' },
          { key: 'a', type: 'boolean', value: 'yes' },
        ],
      }),
    );
    expect(issues.map((issue) => issue.field)).toEqual([
      'headers.0',
      'headers.1',
      'headers.2',
      'headers.2',
    ]);
  });
});

describe('publish body', () => {
  it('sends only the properties that are set, with typed headers', () => {
    const body = toPublishBody(
      draft({
        routingKey: 'order.created',
        properties: {
          ...emptyDraft().properties,
          priority: '3',
          expiration: '1000',
          timestamp: true,
        },
        headers: [
          { key: 'n', type: 'number', value: '1.5' },
          { key: 'b', type: 'boolean', value: 'false' },
          { key: 's', type: 'string', value: '007' },
        ],
      }),
      NOW,
    );
    expect(body).toEqual({
      properties: {
        delivery_mode: 2,
        content_type: 'application/json',
        priority: 3,
        expiration: '1000',
        timestamp: NOW.getTime() / 1000,
        headers: { n: 1.5, b: false, s: '007' },
      },
      routing_key: 'order.created',
      payload: '{}',
      payload_encoding: 'string',
    });
  });

  it('marks transient messages with delivery mode 1', () => {
    expect(toPublishBody(withProps({ persistent: false }), NOW).properties.delivery_mode).toBe(1);
  });

  it('sends base64 payloads without whitespace', () => {
    const body = toPublishBody(draft({ payload: 'aG\nk=', payloadFormat: 'base64' }), NOW);
    expect(body).toMatchObject({ payload: 'aGk=', payload_encoding: 'base64' });
  });

  it('turns received headers back into editable rows', () => {
    expect(rowsFromHeaders({ a: 1, b: true, c: 'x', d: [1, 2] })).toEqual([
      { key: 'a', type: 'number', value: '1' },
      { key: 'b', type: 'boolean', value: 'true' },
      { key: 'c', type: 'string', value: 'x' },
      { key: 'd', type: 'string', value: '[1,2]' },
    ]);
    expect(rowsFromHeaders(undefined)).toEqual([]);
  });
});

describe('templates', () => {
  it('finds placeholders once each, spaces allowed', () => {
    expect(placeholders('{{a}} {{ b }} {{a}} {{ not valid }}')).toEqual(['a', 'b']);
  });

  it('fills built-ins, with a fresh uuid per use', () => {
    expect(renderText('{{uuid}} {{uuid}} {{seq}} {{now}}', ctx({ seq: 7 }))).toBe(
      'id-1 id-2 7 2026-12-03T10:00:00.000Z',
    );
  });

  it('lets custom variables override built-ins and leaves unknown ones as written', () => {
    expect(
      renderText('{{seq}} {{region}} {{missing}}', ctx({ variables: { seq: 'x', region: 'eu' } })),
    ).toBe('x eu {{missing}}');
  });

  it('renders routing key, payload, ids and header values but not the exchange', () => {
    const rendered = renderDraft(
      draft({
        exchange: '{{seq}}',
        routingKey: 'orders.{{seq}}',
        payload: '{"id":"{{uuid}}"}',
        headers: [{ key: 'trace', type: 'string', value: '{{uuid}}' }],
        properties: { ...emptyDraft().properties, messageId: '{{uuid}}' },
      }),
      ctx({ seq: 2 }),
    );
    expect(rendered).toMatchObject({ exchange: '{{seq}}', routingKey: 'orders.2' });
    const ids = [rendered.payload, rendered.headers[0]!.value, rendered.properties.messageId];
    expect(ids.map((rendered) => rendered.match(/id-\d/)?.[0]).sort()).toEqual([
      'id-1',
      'id-2',
      'id-3',
    ]);
  });

  it('renders a batch with seq running from 1', () => {
    const batch = renderBatch(draft({ routingKey: 'k.{{seq}}' }), {
      count: 3,
      variables: {},
      now: NOW,
      uuid: () => 'u',
    });
    expect(batch.map((messageDraft) => messageDraft.routingKey)).toEqual(['k.1', 'k.2', 'k.3']);
  });

  it('lists placeholders that are neither built in nor defined', () => {
    const messageDraft = draft({ routingKey: '{{region}}.{{seq}}', payload: '{{tenant}}' });
    expect(unknownPlaceholders(messageDraft, { region: 'eu' })).toEqual(['tenant']);
  });

  it('round-trips through an export file', () => {
    const template = {
      name: 'Order',
      draft: draft({ routingKey: 'a' }),
      variables: { region: 'eu' },
    };
    expect(parseTemplateFile(JSON.parse(JSON.stringify(templateFile([template]))))).toEqual({
      templates: [template],
      errors: [],
    });
  });

  it('imports what it can from a damaged file and names the rest', () => {
    const result = parseTemplateFile({
      version: 1,
      templates: [
        {
          name: 'ok',
          draft: { routingKey: 5, payloadFormat: 'xml', headers: [{ key: 'h', type: 'date' }] },
        },
        { name: '', draft: {} },
        'junk',
      ],
    });
    expect(result.templates).toHaveLength(1);
    expect(result.templates[0]!.draft).toMatchObject({
      routingKey: '',
      payloadFormat: 'json',
      headers: [{ key: 'h', type: 'string', value: '' }],
    });
    expect(result.errors).toEqual([
      'Entry 2 has no name or no message',
      'Entry 3 has no name or no message',
    ]);
  });

  it('refuses files of another kind or version', () => {
    expect(parseTemplateFile([]).errors).toHaveLength(1);
    expect(parseTemplateFile({ version: 2, templates: [] }).errors[0]).toMatch(/version 2/);
  });
});

describe('payload views', () => {
  it('validates base64 by alphabet and padding', () => {
    expect(isBase64('')).toBe(true);
    expect(isBase64('aGk=')).toBe(true);
    expect(isBase64('aGk')).toBe(false);
    expect(isBase64('a$k=')).toBe(false);
  });

  it('round-trips bytes through base64', () => {
    const bytes = Uint8Array.from([0, 255, 16, 128]);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it('pretty-prints JSON payloads', () => {
    expect(payloadViews('{"a":1}', 'string')).toMatchObject({
      text: '{"a":1}',
      json: '{\n  "a": 1\n}',
    });
  });

  it('keeps text that only looks like JSON as text', () => {
    expect(payloadViews('{oops', 'string').json).toBeUndefined();
  });

  it('decodes UTF-8 from base64 and treats invalid UTF-8 as binary', () => {
    expect(payloadViews(bytesToBase64(new TextEncoder().encode('zażółć')), 'base64').text).toBe(
      'zażółć',
    );
    expect(
      payloadViews(bytesToBase64(Uint8Array.from([0xff, 0xfe])), 'base64').text,
    ).toBeUndefined();
  });

  it('dumps bytes as offset, hex and printable ASCII', () => {
    const dump = hexDump(new TextEncoder().encode('Hello, rabbit!\n\0xyz'));
    expect(dump.split('\n')).toEqual([
      '00000000  48 65 6c 6c 6f 2c 20 72 61 62 62 69 74 21 0a 00  Hello, rabbit!..',
      '00000010  78 79 7a                                         xyz',
    ]);
    expect(hexDump(new Uint8Array())).toBe('');
  });
});

describe('x-death', () => {
  it('reads RabbitMQ death records, newest first as sent', () => {
    expect(
      deathRecords({
        'x-death': [
          {
            queue: 'orders.created',
            reason: 'rejected',
            count: 2,
            exchange: 'orders',
            'routing-keys': ['order.created'],
            time: 1700000000,
          },
          { queue: 'orders.retry', reason: 'expired', exchange: '' },
        ],
      }),
    ).toEqual([
      {
        queue: 'orders.created',
        reason: 'rejected',
        count: 2,
        exchange: 'orders',
        routingKeys: ['order.created'],
        time: 1700000000,
      },
      { queue: 'orders.retry', reason: 'expired', count: 1, exchange: '', routingKeys: [] },
    ]);
  });

  it('ignores headers a publisher forged into another shape', () => {
    expect(deathRecords({ 'x-death': 'nope' })).toEqual([]);
    expect(deathRecords({ 'x-death': [{ queue: 1 }, null] })).toEqual([]);
    expect(deathRecords(undefined)).toEqual([]);
  });

  it('explains known reasons and passes unknown ones through', () => {
    expect(deathReasonLabel('maxlen')).toBe('Queue length limit exceeded');
    expect(deathReasonLabel('future_reason')).toBe('future_reason');
  });
});

describe('peek side effects', () => {
  const classic = { type: 'classic', brokerVersion: '4.1.0' };

  it('blocks streams and nothing else', () => {
    expect(peekUnsupported('stream')).toMatch(/stream reader/);
    expect(peekUnsupported('quorum')).toBeUndefined();
  });

  it('warns that consuming removes messages, and nothing else', () => {
    expect(peekSideEffects(classic, 'consume')).toEqual([
      expect.objectContaining({ severity: 'warn', message: expect.stringMatching(/removed/) }),
    ]);
  });

  it('warns about redelivery and order on every requeue', () => {
    expect(
      peekSideEffects(classic, 'requeue')
        .map((sideEffect) => sideEffect.message)
        .join(),
    ).toMatch(/redelivered.*order/);
  });

  it('counts towards delivery-limit on quorum queues before 4.3, naming the limit', () => {
    const [first] = peekSideEffects(
      { type: 'quorum', brokerVersion: '4.2.9', deliveryLimit: 5 },
      'requeue',
    );
    expect(first).toEqual({ severity: 'warn', message: expect.stringMatching(/After 5/) });
  });

  it('assumes the worst when the broker version is unknown', () => {
    expect(
      peekSideEffects({ type: 'quorum', brokerVersion: undefined }, 'requeue')[0]?.severity,
    ).toBe('warn');
  });

  it('only mentions x-acquired-count on quorum queues since 4.3', () => {
    expect(peekSideEffects({ type: 'quorum', brokerVersion: '4.3.0' }, 'requeue')[0]).toEqual({
      severity: 'info',
      message: expect.stringMatching(/x-acquired-count/),
    });
  });

  it('mentions consumers only when there are some', () => {
    expect(peekSideEffects({ ...classic, consumers: 0 }, 'requeue')).toHaveLength(1);
    expect(peekSideEffects({ ...classic, consumers: 2 }, 'requeue')).toHaveLength(2);
  });

  it('reads delivery-limit from the argument first, then the policy', () => {
    expect(
      deliveryLimitOf({
        arguments: { 'x-delivery-limit': 3 },
        effective_policy_definition: { 'delivery-limit': 9 },
      }),
    ).toBe(3);
    expect(
      deliveryLimitOf({ arguments: {}, effective_policy_definition: { 'delivery-limit': 9 } }),
    ).toBe(9);
    expect(deliveryLimitOf({ arguments: {} })).toBeUndefined();
  });

  it('turns the empty-properties array of the API into an object', () => {
    const peekedMessage = normaliseGotMessage({
      payload_bytes: 1,
      redelivered: false,
      exchange: '',
      routing_key: 'q',
      message_count: 0,
      properties: [],
      payload: 'x',
      payload_encoding: 'string',
    });
    expect(peekedMessage.properties).toEqual({});
  });
});
