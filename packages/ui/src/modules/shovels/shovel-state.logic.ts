import type { ShovelState } from '@rabbit-ui/core/shovels/list.dto';
import type { Tone } from '@platform/ui/tone.dto';

export const STATE_TONE: Record<ShovelState, Tone> = {
  running: 'ok',
  starting: 'warn',
  pending: 'warn',
  terminated: 'err',
  unknown: 'off',
};

export const STATE_LABEL: Record<ShovelState, string> = {
  running: 'Running',
  starting: 'Starting',
  pending: 'Pending',
  terminated: 'Terminated',
  unknown: 'Unknown',
};

export const isStarting = (state: ShovelState): boolean =>
  state === 'starting' || state === 'pending';
