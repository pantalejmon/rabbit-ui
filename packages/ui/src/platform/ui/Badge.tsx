import type { CSSProperties, ReactNode } from 'react';
import type { Tone } from './tone';

/** `off` renders the neutral badge. */
export type BadgeTone = Tone | 'accent';

export function Badge({
  tone,
  children,
  title,
  style,
  className,
}: {
  tone?: BadgeTone | undefined;
  children: ReactNode;
  title?: string;
  style?: CSSProperties;
  className?: string;
}) {
  const classes = ['badge', tone && tone !== 'off' && `badge--${tone}`, className]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={classes} style={style} title={title}>
      {children}
    </span>
  );
}
