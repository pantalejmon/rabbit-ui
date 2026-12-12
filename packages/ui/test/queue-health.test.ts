import { describe, expect, it } from 'vitest';
import { queueId } from '@rabbit-ui/core/topology/model.logic';
import type { TopologyNode } from '@rabbit-ui/core/topology/model.dto';
import { queueHealth } from '../src/modules/topology/canvas/node-model.logic';

const queue = (type: string): TopologyNode =>
  ({ id: queueId('/', 'q'), kind: 'queue', vhost: '/', name: 'q', type }) as TopologyNode;
const waiting = { messages: 5, consumers: 0, state: 'running' };

describe('queueHealth', () => {
  it('warns about messages without a consumer on classic and quorum queues', () => {
    expect(queueHealth(queue('classic'), waiting)).toBe('warn');
    expect(queueHealth(queue('quorum'), waiting)).toBe('warn');
  });

  it('does not warn on a stream, which keeps its messages for readers to come', () => {
    expect(queueHealth(queue('stream'), waiting)).toBe('ok');
  });

  it('flags a queue that is not running, streams included', () => {
    expect(queueHealth(queue('stream'), { ...waiting, state: 'down' })).toBe('err');
  });

  it('is ok without stats', () => {
    expect(queueHealth(queue('classic'), undefined)).toBe('ok');
  });
});
