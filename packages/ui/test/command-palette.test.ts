import { describe, expect, it } from 'vitest';
import { rankCommands } from '../src/platform/shell/palette/commands.logic';
import type { Command } from '../src/platform/shell/palette/commands.dto';

const command = (label: string, detail?: string, group = 'Queues'): Command => ({
  id: `${group}:${label}`,
  group,
  label,
  ...(detail ? { detail } : {}),
});

const labels = (commands: Command[]) => commands.map((result) => result.label);

const ALL = [
  command('Overview', undefined, 'Go to'),
  command('orders.created', 'quorum'),
  command('payments.created', 'classic'),
  command('orders', 'topic', 'Exchanges'),
  command('audit.log', 'stream'),
];

describe('rankCommands', () => {
  it('lists everything in the given order for an empty query, up to the limit', () => {
    expect(labels(rankCommands(ALL, '  '))).toEqual(labels(ALL));
    expect(rankCommands(ALL, '', 2)).toHaveLength(2);
  });

  it('puts exact and prefix matches before matches inside a name', () => {
    expect(labels(rankCommands(ALL, 'orders'))).toEqual(['orders', 'orders.created']);
    expect(labels(rankCommands(ALL, 'created'))).toEqual(['orders.created', 'payments.created']);
  });

  it('finds the letters in order with gaps, after real substrings', () => {
    expect(labels(rankCommands(ALL, 'pcr'))).toEqual(['payments.created']);
    expect(labels(rankCommands(ALL, 'adlg'))).toEqual(['audit.log']);
    const both = [command('payments.created'), command('ipcrouter')];
    expect(labels(rankCommands(both, 'pcr'))).toEqual(['ipcrouter', 'payments.created']);
  });

  it('is case-insensitive and needs every word to match', () => {
    expect(labels(rankCommands(ALL, 'ORDERS quorum'))).toEqual(['orders.created']);
    expect(rankCommands(ALL, 'orders missing')).toEqual([]);
  });

  it('ranks a label match above a detail match', () => {
    const commands = [command('archive', 'stream'), command('stream.raw', 'classic')];
    expect(labels(rankCommands(commands, 'stream'))).toEqual(['stream.raw', 'archive']);
  });
});
