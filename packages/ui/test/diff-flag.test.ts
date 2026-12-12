import { describe, expect, it } from 'vitest';
import { diffFlag } from '../src/modules/topology/canvas/node-model.logic';

describe('diffFlag', () => {
  it('says in words which side a compared object is on, not by colour alone', () => {
    expect(diffFlag('only-source')).toMatchObject({ label: 'Source only', tone: 'ok' });
    expect(diffFlag('only-target')).toMatchObject({ label: 'Target only', tone: 'err' });
    expect(diffFlag('changed')).toMatchObject({ label: 'Changed', tone: 'warn' });
  });

  it('adds nothing to unchanged objects or outside a comparison', () => {
    expect(diffFlag('same')).toBeUndefined();
    expect(diffFlag(undefined)).toBeUndefined();
  });
});
