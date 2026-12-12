import { describe, expect, it } from 'vitest';
import { TITLE_BAR_HEIGHT_PX, titleBarOverlay } from '../src/title-bar.logic.js';

describe('titleBarOverlay', () => {
  it('draws light symbols on the dark top bar', () => {
    expect(titleBarOverlay('#16171b')).toEqual({
      color: '#16171b',
      symbolColor: '#ececef',
      height: TITLE_BAR_HEIGHT_PX,
    });
  });

  it('draws dark symbols on the light top bar', () => {
    expect(titleBarOverlay('#ffffff').symbolColor).toBe('#17181c');
  });

  it('takes the colour as Chromium reports it, in capitals', () => {
    expect(titleBarOverlay('#FFFFFF')).toMatchObject({ color: '#ffffff', symbolColor: '#17181c' });
  });

  it('understands short hex colours', () => {
    expect(titleBarOverlay('#fff')).toMatchObject({ color: '#fff', symbolColor: '#17181c' });
  });

  it('keeps the dark default before the page names a colour', () => {
    expect(titleBarOverlay(null)).toMatchObject({ color: '#16171b', symbolColor: '#ececef' });
  });

  it('keeps the dark default for anything but a hex colour', () => {
    for (const value of ['red', 'rgb(255 255 255)', '#ffff', '', '#gggggg', 'url(x)']) {
      expect(titleBarOverlay(value).color).toBe('#16171b');
    }
  });
});
