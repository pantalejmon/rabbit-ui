import { describe, expect, it } from 'vitest';
import { parseHeaders } from '../src/modules/topology/simulator/simulation.logic';

describe('parseHeaders', () => {
  it('parses key=value and key: value lines with types', () => {
    expect(parseHeaders('region=eu\npriority: 5\nflag=true\n\n  bad line\nempty=')).toEqual({
      region: 'eu',
      priority: 5,
      flag: true,
      empty: '',
    });
  });
});
