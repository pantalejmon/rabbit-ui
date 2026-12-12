import type { WindowCommand, WindowControlsRequest } from './window-controls.dto.js';

/**
 * The window buttons the UI draws itself on Linux, where Electron's own are a fixed 24 px wide
 * whatever the height of the bar (docs/desktop.md#window). The page has no Electron, so it asks
 * through the app scheme: `GET rabbit-ui://app/_window` for the state, `POST …/_window/{command}`
 * to act. Only the window's own page can load that scheme.
 */
export const WINDOW_CONTROLS_PATH = '/_window';
const COMMANDS: readonly WindowCommand[] = ['minimize', 'toggle-maximize', 'close'];

/** Linux only: Windows' own buttons are proper (and offer snap layouts), macOS has its lights. */
export function uiDrawsWindowControls(platform: NodeJS.Platform): boolean {
  return platform === 'linux';
}

/** The window request `pathname` and `method` make, or `undefined` for any other path. */
export function windowControlsRequest(
  pathname: string,
  method: string,
): WindowControlsRequest | undefined {
  if (pathname !== WINDOW_CONTROLS_PATH && !pathname.startsWith(`${WINDOW_CONTROLS_PATH}/`)) {
    return undefined;
  }
  if (pathname === WINDOW_CONTROLS_PATH) {
    return method === 'GET' ? { kind: 'state' } : { kind: 'invalid' };
  }
  const command = COMMANDS.find((command) => pathname === `${WINDOW_CONTROLS_PATH}/${command}`);
  return command && method === 'POST' ? { kind: 'command', command } : { kind: 'invalid' };
}
