import { describe, expect, it } from 'vitest';
import { windowShortcut } from '../src/shortcuts.logic.js';
import type { KeyInput } from '../src/shortcuts.dto.js';

const press = (key: string, modifiers: Partial<KeyInput> = {}): KeyInput => ({
  type: 'keyDown',
  key,
  control: false,
  shift: false,
  alt: false,
  meta: false,
  ...modifiers,
});

describe('windowShortcut', () => {
  it('reloads with Ctrl+R and F5', () => {
    expect(windowShortcut(press('r', { control: true }))).toBe('reload');
    expect(windowShortcut(press('R', { control: true }))).toBe('reload');
    expect(windowShortcut(press('F5'))).toBe('reload');
  });

  it('zooms with Ctrl and +, =, - and 0', () => {
    expect(windowShortcut(press('=', { control: true }))).toBe('zoom-in');
    expect(windowShortcut(press('+', { control: true, shift: true }))).toBe('zoom-in');
    expect(windowShortcut(press('-', { control: true }))).toBe('zoom-out');
    expect(windowShortcut(press('0', { control: true }))).toBe('zoom-reset');
  });

  it('toggles full screen with F11 and the developer tools with F12 or Ctrl+Shift+I', () => {
    expect(windowShortcut(press('F11'))).toBe('toggle-full-screen');
    expect(windowShortcut(press('F12'))).toBe('toggle-dev-tools');
    expect(windowShortcut(press('I', { control: true, shift: true }))).toBe('toggle-dev-tools');
  });

  it('leaves every other key to the page', () => {
    // Ctrl+K opens the command palette, Ctrl+C copies, letters are typed
    expect(windowShortcut(press('k', { control: true }))).toBeUndefined();
    expect(windowShortcut(press('c', { control: true }))).toBeUndefined();
    expect(windowShortcut(press('r'))).toBeUndefined();
    expect(windowShortcut(press('i', { control: true }))).toBeUndefined();
  });

  it('ignores key releases and presses with Alt or Meta', () => {
    expect(windowShortcut({ ...press('r', { control: true }), type: 'keyUp' })).toBeUndefined();
    expect(windowShortcut(press('r', { control: true, alt: true }))).toBeUndefined();
    expect(windowShortcut(press('F5', { meta: true }))).toBeUndefined();
  });
});
