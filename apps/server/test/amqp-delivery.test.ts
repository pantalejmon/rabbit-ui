import { describe, expect, it } from 'vitest';
import { payloadOf, plainHeaderValue } from '../src/modules/messages/amqp-delivery.logic.js';
import { amqpUrlForVhost } from '../src/modules/connections/connection-url.util.js';

describe('payload like the management API shows it', () => {
  it('returns valid UTF-8 as text and anything else as base64', () => {
    expect(payloadOf(Buffer.from('zażółć'), 100)).toEqual({
      payload: 'zażółć',
      payload_encoding: 'string',
      payload_bytes: 10,
    });
    expect(payloadOf(Buffer.from([0xff, 0x00, 0xfe]), 100)).toEqual({
      payload: '/wD+',
      payload_encoding: 'base64',
      payload_bytes: 3,
    });
  });

  it('keeps a truncated payload as text when the cut splits a character', () => {
    // "ż" is two bytes; cutting after its first byte must not turn the text into base64
    const result = payloadOf(Buffer.from('abż'), 3);
    expect(result).toEqual({ payload: 'ab', payload_encoding: 'string', payload_bytes: 4 });
  });

  it('handles an empty payload', () => {
    expect(payloadOf(Buffer.alloc(0), 10)).toMatchObject({
      payload: '',
      payload_encoding: 'string',
    });
  });
});

describe('header values as plain JSON', () => {
  it('unwraps AMQP timestamps and decimals, also inside x-death', () => {
    const xDeath = [
      { count: 1, reason: 'rejected', time: { '!': 'timestamp', value: 1_700_000_000 } },
    ];
    expect(
      plainHeaderValue({
        'x-death': xDeath,
        price: { '!': 'decimal', value: { places: 2, digits: 1999 } },
      }),
    ).toEqual({
      'x-death': [{ count: 1, reason: 'rejected', time: 1_700_000_000 }],
      price: 19.99,
    });
  });

  it('turns byte arrays into text when they are UTF-8, base64 otherwise', () => {
    expect(plainHeaderValue(Buffer.from('eu'))).toBe('eu');
    expect(plainHeaderValue(Buffer.from([0xff]))).toBe('/w==');
  });
});

describe('AMQP URL per vhost', () => {
  it('replaces the path with the encoded vhost and keeps everything else', () => {
    expect(amqpUrlForVhost('amqp://u:p@host:5672', '/')).toBe('amqp://u:p@host:5672/%2F');
    expect(amqpUrlForVhost('amqps://host/old?heartbeat=5', 'shop')).toBe(
      'amqps://host/shop?heartbeat=5',
    );
  });
});
