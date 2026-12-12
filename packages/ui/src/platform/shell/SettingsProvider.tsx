import { useLocalStorage } from '@platform/storage/useLocalStorage';
import { createContext, useEffect, useMemo, type ReactNode } from 'react';
import { FOCUS_DEPTHS } from './settings.constants';
import type { FocusDepth, PollInterval, Settings, Theme } from './settings.dto';
import type { JSX } from 'react';

export const SettingsContext = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }): JSX.Element {
  const [theme, setTheme] = useLocalStorage<Theme>('rabbit-ui.theme', 'dark');
  const [pollMs, setPollMs] = useLocalStorage<PollInterval>('rabbit-ui.poll', 5000);
  const [railCollapsed, setRailCollapsed] = useLocalStorage('rabbit-ui.rail-collapsed', false);
  const [focusDepth, setFocusDepth] = useLocalStorage<FocusDepth>('rabbit-ui.focus-depth', 2);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // the desktop app colours its window buttons by it (docs/desktop.md#window)
    themeColorMeta().content = getComputedStyle(document.documentElement)
      .getPropertyValue('--surface-1')
      .trim();
  }, [theme]);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      pollMs,
      setPollMs,
      railCollapsed,
      setRailCollapsed,
      // a stored value from elsewhere falls back to the default
      focusDepth: FOCUS_DEPTHS.includes(focusDepth) ? focusDepth : 2,
      setFocusDepth,
    }),
    [
      theme,
      setTheme,
      pollMs,
      setPollMs,
      railCollapsed,
      setRailCollapsed,
      focusDepth,
      setFocusDepth,
    ],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

function themeColorMeta(): HTMLMetaElement {
  const existing = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (existing) {
    return existing;
  }
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  document.head.append(meta);
  return meta;
}
