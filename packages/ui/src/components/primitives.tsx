import type { ReactNode } from 'react';
import type { ApiProblem } from '@rabbit-ui/core';
import { AlertTriangle, CircleCheck, Info, OctagonAlert } from 'lucide-react';

export type Tone = 'ok' | 'warn' | 'err' | 'info' | 'accent' | 'off';

export function Led({
  tone = 'off',
  pulse,
  title,
}: {
  tone?: Tone;
  pulse?: boolean;
  title?: string;
}) {
  return (
    <span
      className={`led led--${tone}${pulse ? ' led--pulse' : ''}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      title={title}
    />
  );
}

export function Tag({
  tone,
  plain,
  children,
  style,
  className = '',
}: {
  tone?: Exclude<Tone, 'off'> | undefined;
  plain?: boolean;
  children: ReactNode;
  style?: React.CSSProperties;
  className?: string;
}) {
  return (
    <span
      className={`tag${tone ? ` tag--${tone}` : ''}${plain ? ' tag--plain' : ''} ${className}`}
      style={style}
    >
      {children}
    </span>
  );
}

export function Panel({
  index,
  title,
  meta,
  flush,
  children,
  className = '',
}: {
  index?: string;
  title: ReactNode;
  meta?: ReactNode;
  flush?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel__header">
        {index && <span className="panel__index">{index}</span>}
        <h2 className="panel__title">{title}</h2>
        {meta && <div className="panel__meta">{meta}</div>}
      </header>
      <div className={flush ? 'panel__body panel__body--flush' : 'panel__body'}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  unit,
  sub,
  aside,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="stat">
      <div className="stat__label">
        <span className="label">{label}</span>
        {aside}
      </div>
      <div className="stat__value">
        {value}
        {unit && <span className="stat__unit">{unit}</span>}
      </div>
      {sub && <div className="stat__sub">{sub}</div>}
    </div>
  );
}

export function Meter({
  percent,
  limitPercent,
  label,
  level,
}: {
  percent: number | undefined;
  limitPercent?: number | undefined;
  label: ReactNode;
  level?: 'ok' | 'warn' | 'err' | undefined;
}) {
  return (
    <div className="meter" data-level={level}>
      <div
        className="meter__track"
        role="meter"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="meter__fill" style={{ width: `${percent ?? 0}%` }} />
        {limitPercent !== undefined && (
          <div
            className="meter__limit"
            style={{ left: `${limitPercent}%` }}
            title="alarm threshold"
          />
        )}
      </div>
      <span className="meter__value">{label}</span>
    </div>
  );
}

const NOTICE_ICON = { err: OctagonAlert, warn: AlertTriangle, ok: CircleCheck, info: Info };

export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'err' | 'warn' | 'ok' | 'info';
  title: ReactNode;
  children?: ReactNode;
}) {
  const Icon = NOTICE_ICON[tone];
  return (
    <div className={`notice notice--${tone}`} role={tone === 'err' ? 'alert' : 'status'}>
      <Icon size={16} style={{ color: `var(--${tone})`, marginTop: 1 }} />
      <div className="notice__body">
        <div className="notice__title">{title}</div>
        {children}
      </div>
    </div>
  );
}

const PROBLEM_HINTS: Partial<Record<ApiProblem['error'], string>> = {
  unauthorized: 'Check the username and password of this connection.',
  forbidden:
    'The broker user is missing a tag or vhost permission. Ask an administrator or use another user.',
  network:
    'Check the management URL, port (default 15672) and that rabbitmq_management is enabled.',
  tls: 'Check the CA certificate, or for a development broker enable "skip verification".',
  timeout: 'The broker did not answer in time. It may be overloaded or behind a firewall.',
  invalid_response:
    'The URL answered, but not like the RabbitMQ management API. Check the path prefix.',
};

export function ProblemNotice({ problem, title }: { problem: ApiProblem; title?: string }) {
  const hint = PROBLEM_HINTS[problem.error];
  return (
    <Notice tone="err" title={title ?? problem.message}>
      {title && <span>{problem.message}</span>}
      {hint && <span className="muted">{hint}</span>}
      <code>
        {problem.error}
        {problem.upstreamStatus ? ` · HTTP ${problem.upstreamStatus}` : ''}
        {problem.brokerReason ? ` · ${problem.brokerReason}` : ''}
      </code>
    </Notice>
  );
}

export function Skeleton({ width = '4ch' }: { width?: string }) {
  return <span className="skeleton" style={{ width }} aria-hidden />;
}

/** Product mark: an exchange (filled) routing to two queues. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path
        d="M8 7.5h4.5M12.5 7.5v9h3M12.5 7.5h3"
        fill="none"
        stroke="var(--text-3)"
        strokeWidth="1.5"
      />
      <rect x="2" y="4.5" width="6" height="6" fill="var(--accent)" />
      <rect
        x="15.75"
        y="4.75"
        width="5.5"
        height="5.5"
        fill="none"
        stroke="var(--text-1)"
        strokeWidth="1.5"
      />
      <rect
        x="15.75"
        y="13.75"
        width="5.5"
        height="5.5"
        fill="none"
        stroke="var(--text-1)"
        strokeWidth="1.5"
      />
    </svg>
  );
}
