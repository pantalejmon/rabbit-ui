import { describe, expect, it } from 'vitest';
import { windowControlsRequest } from '../src/window-controls.logic.js';

describe('windowControlsRequest', () => {
  it('reads the state with GET /_window', () => {
    expect(windowControlsRequest('/_window', 'GET')).toEqual({ kind: 'state' });
  });

  it('acts with POST /_window/{command}', () => {
    expect(windowControlsRequest('/_window/minimize', 'POST')).toEqual({
      kind: 'command',
      command: 'minimize',
    });
    expect(windowControlsRequest('/_window/toggle-maximize', 'POST')).toMatchObject({
      command: 'toggle-maximize',
    });
    expect(windowControlsRequest('/_window/close', 'POST')).toMatchObject({ command: 'close' });
  });

  it('refuses commands by GET, state by POST and unknown commands', () => {
    expect(windowControlsRequest('/_window/close', 'GET')).toEqual({ kind: 'invalid' });
    expect(windowControlsRequest('/_window', 'POST')).toEqual({ kind: 'invalid' });
    expect(windowControlsRequest('/_window/quit', 'POST')).toEqual({ kind: 'invalid' });
    expect(windowControlsRequest('/_window/close/', 'POST')).toEqual({ kind: 'invalid' });
  });

  it('leaves every other path to the server', () => {
    expect(windowControlsRequest('/', 'GET')).toBeUndefined();
    expect(windowControlsRequest('/api/meta', 'GET')).toBeUndefined();
    expect(windowControlsRequest('/_windows', 'GET')).toBeUndefined();
    expect(windowControlsRequest('/topology/_window', 'GET')).toBeUndefined();
  });
});
