export type WindowCommand = 'minimize' | 'toggle-maximize' | 'close';

/** What the UI needs to draw the buttons. */
export interface WindowControlsState {
  /** Whether the UI draws the buttons – elsewhere the system or Electron does. */
  controls: boolean;
  maximized: boolean;
}

export type WindowControlsRequest =
  { kind: 'state' } | { kind: 'command'; command: WindowCommand } | { kind: 'invalid' };
