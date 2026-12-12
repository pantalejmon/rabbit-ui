import { describe, expect, it } from 'vitest';
import {
  deadLetterSources,
  MOVE_SHOVEL_PREFIX,
  moveShovelName,
  moveShovelValue,
} from '../src/messages/move.logic.js';
import type { ViewedMessage } from '../src/messages/peek.dto.js';
import type { StreamMessage } from '../src/messages/stream.dto.js';
import { matchesStreamFilter } from '../src/messages/stream.logic.js';
import { StreamPage } from '../src/messages/stream.page.js';
import { tailBinding } from '../src/messages/tail.logic.js';
import { buildTopology } from '../src/topology/build.logic.js';
import { fixture } from './topology.fixture.js';

const message = (over: Partial<ViewedMessage> = {}): ViewedMessage => ({
  payload: '{"order":42,"status":"Paid"}',
  payload_encoding: 'string',
  payload_bytes: 28,
  redelivered: false,
  exchange: 'orders',
  routing_key: 'order.paid',
  properties: { headers: { tenant: 'eu', retries: 2, flags: { vip: true } } },
  ...over,
});
const at = (offset: number, over: Partial<ViewedMessage> = {}): StreamMessage => ({
  ...message(over),
  offset,
});

describe('stream filter', () => {
  it('matches payload text case-insensitively', () => {
    expect(matchesStreamFilter(message(), { text: 'paid' })).toBe(true);
    expect(matchesStreamFilter(message(), { text: 'refund' })).toBe(false);
  });

  it('never matches binary payloads by text', () => {
    const binary = message({ payload: 'cGFpZA==', payload_encoding: 'base64' });
    expect(matchesStreamFilter(binary, { text: 'paid' })).toBe(false);
  });

  it('matches a header by presence or by its value as text', () => {
    expect(matchesStreamFilter(message(), { header: { key: 'tenant' } })).toBe(true);
    expect(matchesStreamFilter(message(), { header: { key: 'region' } })).toBe(false);
    expect(matchesStreamFilter(message(), { header: { key: 'retries', value: '2' } })).toBe(true);
    expect(matchesStreamFilter(message(), { header: { key: 'tenant', value: 'us' } })).toBe(false);
    expect(
      matchesStreamFilter(message(), { header: { key: 'flags', value: '{"vip":true}' } }),
    ).toBe(true);
  });

  it('requires every part that is set', () => {
    expect(matchesStreamFilter(message(), { text: 'paid', header: { key: 'nope' } })).toBe(false);
    expect(matchesStreamFilter(message(), {})).toBe(true);
  });

  it('copes with a message without headers', () => {
    expect(matchesStreamFilter(message({ properties: {} }), { header: { key: 'tenant' } })).toBe(
      false,
    );
  });
});

describe('stream page', () => {
  it('stops at the count and continues after the last message seen', () => {
    const page = new StreamPage(2, 100, undefined);
    expect(page.add(at(7))).toBeUndefined();
    expect(page.add(at(8))).toBe('count');
    expect(page.result('count')).toMatchObject({ scanned: 2, nextOffset: 9 });
  });

  it('counts non-matching messages as scanned and continues after them', () => {
    const page = new StreamPage(5, 100, { text: 'refund' });
    page.add(at(0));
    page.add(at(1, { payload: 'refund 1' }));
    page.add(at(2));
    expect(page.result('end')).toMatchObject({
      messages: [expect.objectContaining({ offset: 1 })],
      scanned: 3,
      nextOffset: 3,
    });
  });

  it('stops at the scan limit even without a match', () => {
    const page = new StreamPage(5, 2, { text: 'refund' });
    expect(page.add(at(0))).toBeUndefined();
    expect(page.add(at(1))).toBe('scan-limit');
  });

  it('has no next offset when nothing was read', () => {
    expect(new StreamPage(5, 10, undefined).result('end')).toEqual({
      messages: [],
      scanned: 0,
      stoppedBy: 'end',
    });
  });
});

describe('tail binding', () => {
  it('matches everything on topic, fanout and headers exchanges by default', () => {
    expect(tailBinding('orders', 'topic', '')).toEqual({ routingKey: '#', arguments: {} });
    expect(tailBinding('fan', 'fanout', 'ignored')).toEqual({ routingKey: '', arguments: {} });
    expect(tailBinding('h', 'headers', '')).toEqual({
      routingKey: '',
      arguments: { 'x-match': 'all' },
    });
  });

  it('uses the pattern on topic and direct exchanges', () => {
    expect(tailBinding('orders', 'topic', 'order.*')).toMatchObject({ routingKey: 'order.*' });
    expect(tailBinding('d', 'direct', 'pay')).toMatchObject({ routingKey: 'pay' });
  });

  it('needs a key on direct and unknown exchange types', () => {
    expect(tailBinding('d', 'direct', '')).toHaveProperty('error');
    expect(tailBinding('hash', 'x-consistent-hash', '')).toHaveProperty('error');
    expect(tailBinding('hash', 'x-consistent-hash', '10')).toMatchObject({ routingKey: '10' });
  });

  it('refuses the default exchange, which cannot be bound to', () => {
    expect(tailBinding('', 'direct', 'q')).toHaveProperty('error');
  });
});

describe('move shovel', () => {
  it('is named after the queue and the time, with a recognisable prefix', () => {
    const name = moveShovelName('orders.dlq', new Date('2026-12-03T18:55:33.123Z'));
    expect(name).toBe(`${MOVE_SHOVEL_PREFIX}orders.dlq-20261203185533`);
  });

  it('moves what is there now, between existing queues, and deletes itself', () => {
    expect(moveShovelValue('/', 'orders.dlq', { kind: 'queue', queue: 'orders' }, '4.0.0')).toEqual(
      {
        'src-protocol': 'amqp091',
        'src-uri': 'amqp:///%2F',
        'src-queue': 'orders.dlq',
        'src-predeclared': true,
        'src-delete-after': 'queue-length',
        'dest-protocol': 'amqp091',
        'dest-uri': 'amqp:///%2F',
        'dest-predeclared': true,
        'dest-queue': 'orders',
        'ack-mode': 'on-confirm',
      },
    );
  });

  it('publishes to an exchange, keeping routing keys unless one is given', () => {
    const keep = moveShovelValue(
      'shop',
      'q',
      { kind: 'exchange', exchange: 'x', routingKey: '' },
      '4.4.1',
    );
    expect(keep).toMatchObject({ 'dest-uri': 'amqp:///shop', 'dest-exchange': 'x' });
    expect(keep).not.toHaveProperty('dest-exchange-key');
    expect(
      moveShovelValue('shop', 'q', { kind: 'exchange', exchange: 'x', routingKey: 'k' }, '4.4.1'),
    ).toMatchObject({ 'dest-exchange-key': 'k' });
  });

  // regression: 3.13 answers 400 "Unrecognised terms" to the predeclared keys
  it('leaves out the predeclared keys for RabbitMQ 3.13, which rejects them', () => {
    const value = moveShovelValue('/', 'a', { kind: 'queue', queue: 'b' }, '3.13.7');
    expect(value).not.toHaveProperty('src-predeclared');
    expect(value).not.toHaveProperty('dest-predeclared');
    expect(value).toMatchObject({ 'src-queue': 'a', 'dest-queue': 'b' });
  });
});

describe('dead-letter sources', () => {
  it('lists every queue whose dead-letter exchange reaches the queue', () => {
    const topology = buildTopology({ vhost: 'shop', ...fixture });
    // orders.created by argument, both payments queues through the payments-dlx policy
    expect(deadLetterSources(topology, 'shop', 'orders.dlq')).toEqual([
      'orders.created',
      'payments.incoming',
      'payments.refunds',
    ]);
  });

  it('finds the single original queue of a dead-letter queue', () => {
    const topology = buildTopology({
      vhost: 'v',
      exchanges: [
        {
          name: 'dlx',
          vhost: 'v',
          type: 'fanout',
          durable: true,
          auto_delete: false,
          internal: false,
          arguments: {},
        },
      ],
      queues: [
        {
          name: 'work',
          vhost: 'v',
          type: 'classic',
          durable: true,
          auto_delete: false,
          exclusive: false,
          arguments: { 'x-dead-letter-exchange': 'dlx' },
        },
        {
          name: 'other',
          vhost: 'v',
          type: 'classic',
          durable: true,
          auto_delete: false,
          exclusive: false,
          arguments: {},
        },
        {
          name: 'dlq',
          vhost: 'v',
          type: 'classic',
          durable: true,
          auto_delete: false,
          exclusive: false,
          arguments: {},
        },
      ],
      bindings: [
        {
          source: 'dlx',
          vhost: 'v',
          destination: 'dlq',
          destination_type: 'queue',
          routing_key: '',
          arguments: {},
          properties_key: '~',
        },
      ],
    });
    expect(deadLetterSources(topology, 'v', 'dlq')).toEqual(['work']);
    expect(deadLetterSources(topology, 'v', 'other')).toEqual([]);
  });
});
