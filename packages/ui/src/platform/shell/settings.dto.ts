export type Theme = 'dark' | 'light';

/** Refresh interval of polled views in milliseconds; 0 = paused. */
export type PollInterval = 0 | 2000 | 5000 | 10000 | 30000;

/** Hops around an object opened from the palette or the explorer (docs/navigation.md). */
export type FocusDepth = 1 | 2 | 3;

/** The viewer's preferences and their setters, from `useSettings`. */
export interface Settings {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  pollMs: PollInterval;
  setPollMs: (pollMs: PollInterval) => void;
  railCollapsed: boolean;
  setRailCollapsed: (collapsed: boolean) => void;
  focusDepth: FocusDepth;
  setFocusDepth: (depth: FocusDepth) => void;
}
