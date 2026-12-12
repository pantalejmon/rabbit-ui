import { describe, expect, it } from 'vitest';
import { updatesDisabledBecause } from '../src/updates.logic.js';
import type { UpdateEnvironment } from '../src/updates.dto.js';

const installed = (platform: NodeJS.Platform, env: NodeJS.ProcessEnv = {}): UpdateEnvironment => ({
  isPackaged: true,
  platform,
  env,
});

describe('updatesDisabledBecause', () => {
  it('updates installed apps on Windows and macOS', () => {
    expect(updatesDisabledBecause(installed('win32'))).toBeUndefined();
    expect(updatesDisabledBecause(installed('darwin'))).toBeUndefined();
  });

  it('updates the Linux AppImage, not a system package', () => {
    expect(
      updatesDisabledBecause(installed('linux', { APPIMAGE: '/apps/rabbit-ui.AppImage' })),
    ).toBeUndefined();
    expect(updatesDisabledBecause(installed('linux'))).toMatch(/not as an AppImage/);
  });

  it('does not update the portable Windows build, which the updater would install over', () => {
    expect(
      updatesDisabledBecause(installed('win32', { PORTABLE_EXECUTABLE_DIR: 'D:\\tools' })),
    ).toMatch(/portable/);
  });

  it('never updates a copy started from a checkout', () => {
    expect(updatesDisabledBecause({ isPackaged: false, platform: 'win32', env: {} })).toMatch(
      /checkout/,
    );
  });

  it.each(['false', 'FALSE', '0', 'no', ' off '])('is switched off by %j', (value) => {
    expect(updatesDisabledBecause(installed('win32', { RABBIT_UI_AUTO_UPDATE: value }))).toMatch(
      /RABBIT_UI_AUTO_UPDATE/,
    );
  });

  it.each(['true', '1', ''])('stays on for %j', (value) => {
    expect(
      updatesDisabledBecause(installed('darwin', { RABBIT_UI_AUTO_UPDATE: value })),
    ).toBeUndefined();
  });
});
