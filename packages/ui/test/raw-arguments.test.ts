import { describe, expect, it } from 'vitest';
import { argumentRows, parseArguments } from '../src/modules/topology/editing/raw-arguments.logic';

describe('argumentRows', () => {
  it('gives one empty line for no arguments', () => {
    expect(argumentRows({})).toEqual([{ key: '', value: '' }]);
  });

  it('leaves out the keys to skip', () => {
    expect(argumentRows({ 'x-match': 'all', format: 'pdf' }, ['x-match'])).toEqual([
      { key: 'format', value: 'pdf' },
    ]);
  });

  it('gives back the same arguments once parsed', () => {
    const args = { format: 'pdf', priority: 5, urgent: true, empty: '' };
    expect(parseArguments(argumentRows(args))).toEqual(args);
  });

  it('shows other values as JSON', () => {
    expect(argumentRows({ list: [1, 2] })).toEqual([{ key: 'list', value: '[1,2]' }]);
  });
});
