import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Minus, Square, X } from 'lucide-react';
import { useEffect } from 'react';
import { useSession } from '@platform/auth/useSession';
import type { JSX } from 'react';

/**
 * The window buttons of the desktop app on Linux, where Electron's own are a fixed 24 px wide
 * (docs/desktop.md#window). The app answers `/_window` itself; there is no such path in a
 * browser, so nothing is asked there.
 */
const WINDOW_PATH = '/_window';
const WINDOW_KEY = ['desktop-window'] as const;
/** Maximizing arrives as a burst of resize events; the state is read once they settle. */
const RESIZE_SETTLE_MS = 150;

interface WindowState {
  controls: boolean;
  maximized: boolean;
}

async function fetchWindowState(): Promise<WindowState> {
  const res = await fetch(WINDOW_PATH, { headers: { accept: 'application/json' } });
  const body: unknown = res.ok ? await res.json() : undefined;
  const state = body as Partial<WindowState> | undefined;
  return { controls: state?.controls === true, maximized: state?.maximized === true };
}

export function WindowControls(): JSX.Element | null {
  const session = useSession();
  const queryClient = useQueryClient();
  const desktop = session.data?.mode === 'desktop';
  const state = useQuery({
    queryKey: WINDOW_KEY,
    queryFn: fetchWindowState,
    enabled: desktop,
    staleTime: Infinity,
  });
  const controls = state.data?.controls === true;

  useEffect(() => {
    if (!controls) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => void queryClient.invalidateQueries({ queryKey: WINDOW_KEY }),
        RESIZE_SETTLE_MS,
      );
    };
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [controls, queryClient]);

  if (!controls) {
    return null;
  }
  const act = (command: 'minimize' | 'toggle-maximize' | 'close') => {
    // the window acts at once; a failure leaves it as it is, which the user sees
    void fetch(`${WINDOW_PATH}/${command}`, { method: 'POST' });
  };
  const maximized = state.data?.maximized === true;
  return (
    <div className="window-controls">
      <button
        className="window-controls__button"
        onClick={() => act('minimize')}
        aria-label="Minimize"
        title="Minimize"
      >
        <Minus size={16} strokeWidth={1.75} aria-hidden />
      </button>
      <button
        className="window-controls__button"
        onClick={() => act('toggle-maximize')}
        aria-label={maximized ? 'Restore' : 'Maximize'}
        title={maximized ? 'Restore' : 'Maximize'}
      >
        {maximized ? (
          <Copy size={14} strokeWidth={1.75} aria-hidden />
        ) : (
          <Square size={13} strokeWidth={1.75} aria-hidden />
        )}
      </button>
      <button
        className="window-controls__button window-controls__button--close"
        onClick={() => act('close')}
        aria-label="Close"
        title="Close"
      >
        <X size={16} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}
