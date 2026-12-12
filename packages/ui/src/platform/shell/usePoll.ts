import { useSettings } from './useSettings';
/** `refetchInterval` for TanStack Query honouring the global refresh setting. */
export function usePoll(): number | false {
  const { pollMs } = useSettings();
  return pollMs === 0 ? false : pollMs;
}
