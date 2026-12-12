import type { ReactNode } from 'react';

export interface DropdownOption {
  value: string;
  label: ReactNode;
  hint?: ReactNode;
  marker?: ReactNode;
  /** What the filter matches; the value when unset. */
  text?: string;
}
