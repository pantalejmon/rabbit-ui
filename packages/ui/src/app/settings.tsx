import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useLocalStorage } from '../lib/useLocalStorage';

export type Theme = 'dark' | 'light';
/** 0 = paused */
export type PollInterval = 0 | 2000 | 5000 | 10000 | 30000;

interface Settings {
  theme: Theme;
  setTheme: (t: Theme) => void;
  pollMs: PollInterval;
  setPollMs: (p: PollInterval) => void;
  railCollapsed: boolean;
  setRailCollapsed: (c: boolean) => void;
}

const Ctx = createContext<Settings | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useLocalStorage<Theme>('rabbit-ui.theme', 'dark');
  const [pollMs, setPollMs] = useLocalStorage<PollInterval>('rabbit-ui.poll', 5000);
  const [railCollapsed, setRailCollapsed] = useLocalStorage('rabbit-ui.rail-collapsed', false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const value = useMemo(
    () => ({ theme, setTheme, pollMs, setPollMs, railCollapsed, setRailCollapsed }),
    [theme, setTheme, pollMs, setPollMs, railCollapsed, setRailCollapsed],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): Settings {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSettings outside SettingsProvider');
  return s;
}

/** `refetchInterval` for TanStack Query honouring the global poll setting. */
export function usePoll(): number | false {
  const { pollMs } = useSettings();
  return pollMs === 0 ? false : pollMs;
}
