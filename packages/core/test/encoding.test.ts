import { describe, expect, it } from 'vitest';
import {
  apiPath,
  encodeSegment,
  normaliseManagementUrl,
  queryString,
} from '../src/management/encoding.util.js';

describe('encodeSegment', () => {
  it('encodes the default vhost', () => expect(encodeSegment('/')).toBe('%2F'));
  it('encodes spaces, slashes and unicode', () =>
    expect(encodeSegment('a b/ć#?')).toBe('a%20b%2F%C4%87%23%3F'));
  it('neutralises dot segments', () => {
    expect(encodeSegment('.')).toBe('%2E');
    expect(encodeSegment('..')).toBe('%2E%2E');
    expect(encodeSegment('orders.created')).toBe('orders.created');
  });
});

describe('apiPath', () => {
  it('encodes every interpolation', () =>
    expect(apiPath`/queues/${'/'}/${'my queue'}`).toBe('/queues/%2F/my%20queue'));
});

describe('queryString', () => {
  it('skips undefined and joins arrays', () =>
    expect(queryString({ a: 1, b: undefined, columns: ['name', 'vhost'], x: true })).toBe(
      '?a=1&columns=name%2Cvhost&x=true',
    ));
  it('returns empty string when nothing is set', () =>
    expect(queryString({ a: undefined })).toBe(''));
});

describe('normaliseManagementUrl', () => {
  it.each([
    ['localhost:15672', 'http://localhost:15672/api'],
    ['http://localhost:15672/', 'http://localhost:15672/api'],
    ['https://mq.example.com/api', 'https://mq.example.com/api'],
    ['https://example.com/rabbitmq/', 'https://example.com/rabbitmq/api'],
  ])('%s → %s', (input, expected) => expect(normaliseManagementUrl(input)).toBe(expected));

  it('rejects amqp URLs with a helpful message', () =>
    expect(() => normaliseManagementUrl('amqp://localhost:5672')).toThrow(/http or https/));
});
