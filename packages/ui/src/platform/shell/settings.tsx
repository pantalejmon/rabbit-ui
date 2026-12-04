import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useLocalStorage } from '@platform/storage/useLocalStorage';

export type Theme = 'dark' | 'light';

/** Refresh interval of polled views in milliseconds; 0 = paused. */
export type PollInterval = 0 | 2000 | 5000 | 10000 | 30000;

export const POLL_INTERVALS: readonly PollInterval[] = [0, 2000, 5000, 10000, 30000];

/** Hops around an object opened from the palette or the explorer (docs/navigation.md). */
export type FocusDepth = 1 | 2 | 3;

export const FOCUS_DEPTHS: readonly FocusDepth[] = [1, 2, 3];

interface Settings {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  pollMs: PollInterval;
  setPollMs: (pollMs: PollInterval) => void;
  railCollapsed: boolean;
  setRailCollapsed: (collapsed: boolean) => void;
  focusDepth: FocusDepth;
  setFocusDepth: (depth: FocusDepth) => void;
}

const SettingsContext = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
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

export function useSettings(): Settings {
  const settings = useContext(SettingsContext);
  if (!settings) {
    throw new Error('useSettings used outside SettingsProvider');
  }
  return settings;
}

/** `refetchInterval` for TanStack Query honouring the global refresh setting. */
export function usePoll(): number | false {
  const { pollMs } = useSettings();
  return pollMs === 0 ? false : pollMs;
}
