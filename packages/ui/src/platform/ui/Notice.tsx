import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { JSX } from 'react';

const ICONS = { err: CircleAlert, warn: TriangleAlert, ok: CircleCheck, info: Info };

export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'err' | 'warn' | 'ok' | 'info';
  title: ReactNode;
  children?: ReactNode;
}): JSX.Element {
  const Icon = ICONS[tone];
  return (
    <div className={`notice notice--${tone}`} role={tone === 'err' ? 'alert' : 'status'}>
      <Icon size={16} />
      <div className="notice__body">
        <div className="notice__title">{title}</div>
        {children}
      </div>
    </div>
  );
}
