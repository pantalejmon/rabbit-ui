import { describe, expect, it } from 'vitest';
import { FILE_VHOST, fileVhosts } from '../src/modules/definitions/compare-sources.logic';

const queue = (name: string, vhost: string) => ({
  name,
  vhost,
  durable: true,
  auto_delete: false,
  arguments: {},
});

describe('fileVhosts', () => {
  it('lists the vhosts of a cluster-wide export, sorted', () => {
    expect(
      fileVhosts({ queues: [queue('a', 'shop'), queue('b', '/'), queue('c', 'shop')] }),
    ).toEqual(['/', 'shop']);
  });

  it('names a per-vhost export, which records no vhost, as the file itself', () => {
    expect(fileVhosts({ queues: [{ name: 'a', durable: true } as never] })).toEqual([FILE_VHOST]);
  });

  it('is empty for a file without topology', () => {
    expect(fileVhosts({})).toEqual([]);
  });
});
