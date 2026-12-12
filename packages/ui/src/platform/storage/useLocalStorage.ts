import { useCallback, useState } from 'react';

/** Per-viewer preference persisted in localStorage; silently in-memory when storage is blocked. */
export function useLocalStorage<TValue>(
  key: string,
  initial: TValue,
): [TValue, (next: TValue) => void] {
  const [value, setValue] = useState<TValue>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as TValue);
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (next: TValue) => {
      setValue(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
    },
    [key],
  );
  return [value, set];
}
