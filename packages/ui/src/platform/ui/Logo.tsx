import type { JSX } from 'react';
/** Product mark: an exchange routing to two queues. */
export function Logo({ size = 22 }: { size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="var(--accent-fill)" />
      <path
        d="M8.5 9h3.5v6h3.5M12 9h3.5"
        fill="none"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <rect x="5" y="7.25" width="3.5" height="3.5" rx="0.8" fill="#fff" />
      <rect
        x="15.5"
        y="7.25"
        width="3.5"
        height="3.5"
        rx="0.8"
        fill="none"
        stroke="#fff"
        strokeWidth="1.4"
      />
      <rect
        x="15.5"
        y="13.25"
        width="3.5"
        height="3.5"
        rx="0.8"
        fill="none"
        stroke="#fff"
        strokeWidth="1.4"
      />
    </svg>
  );
}
