import type { CSSProperties, ReactNode } from 'react';
import type { BadgeTone } from './badge.dto';
import type { JSX } from 'react';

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
}): JSX.Element {
  const classes = ['badge', tone && tone !== 'off' && `badge--${tone}`, className]
    .filter(Boolean)
    .join(' ');
  return (
    <span className={classes} style={style} title={title}>
      {children}
    </span>
  );
}
