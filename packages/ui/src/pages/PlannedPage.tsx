import { ArrowUpRight } from 'lucide-react';
import type { Section } from '../app/sections';
import { useCurrent } from '../app/Shell';
import { issueUrl } from '../lib/env';
import { Tag } from '../components/primitives';

/** Placeholder for sections delivered by later milestones. Honest about what is coming. */
export function PlannedPage({ section, connId }: { section: Section; connId: string }) {
  const { vhost } = useCurrent();
  const p = section.planned!;
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <div className="page-header__crumbs">
            <b>{connId}</b> / {vhost ?? 'all vhosts'} / {section.id}
          </div>
          <h1 className="page-header__title">
            {section.label}
            <small>section {section.index}</small>
          </h1>
        </div>
      </header>
      <div className="blueprint">
        <div className="blueprint__text">
          <div className="chips">
            <Tag tone="accent">planned · {p.milestone}</Tag>
            <Tag>not implemented</Tag>
          </div>
          <h2>{p.summary}</h2>
          <ul>
            {p.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <a
            className="btn btn--sm"
            style={{ width: 'fit-content' }}
            href={issueUrl(p.epic)}
            target="_blank"
            rel="noreferrer"
          >
            Epic #{p.epic} <ArrowUpRight size={12} />
          </a>
        </div>
        <div className="blueprint__art">
          <Schematic />
        </div>
      </div>
    </div>
  );
}

/** Dimensioned drawing of an exchange → queue graph, in the spirit of the coming topology view. */
function Schematic() {
  const node = (x: number, y: number, w: number, label: string, kind: string, accent = false) => (
    <g transform={`translate(${x} ${y})`}>
      <rect
        width={w}
        height="34"
        fill="var(--surface-2)"
        stroke={accent ? 'var(--accent)' : 'var(--line-strong)'}
      />
      <rect width="3" height="34" fill={accent ? 'var(--accent)' : 'var(--text-3)'} />
      <text
        x="12"
        y="14"
        fontSize="8"
        fill="var(--text-3)"
        fontFamily="var(--font-mono)"
        letterSpacing="0.08em"
      >
        {kind}
      </text>
      <text x="12" y="26" fontSize="10.5" fill="var(--text-1)" fontFamily="var(--font-mono)">
        {label}
      </text>
    </g>
  );
  const wire = (d: string, dashed = false, color = 'var(--text-3)') => (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth="1"
      strokeDasharray={dashed ? '4 3' : undefined}
    />
  );
  return (
    <svg
      viewBox="0 0 420 300"
      width="100%"
      style={{ maxWidth: 460 }}
      role="img"
      aria-label="Example topology drawing"
    >
      {wire('M140 77 C 180 77, 180 47, 220 47')}
      {wire('M140 77 C 180 77, 180 117, 220 117')}
      {wire('M140 85 C 190 85, 170 200, 220 200', true, 'var(--warn)')}
      {wire('M330 117 C 360 117, 360 245, 330 245', true, 'var(--err)')}
      {node(20, 60, 120, 'orders', 'TOPIC', true)}
      {node(220, 30, 110, 'orders.created', 'QUORUM')}
      {node(220, 100, 110, 'orders.shipped', 'CLASSIC')}
      {node(220, 183, 110, 'orders.unrouted', 'ALT-EXCHANGE')}
      {node(220, 228, 110, 'orders.dlq', 'DEAD-LETTER')}
      <text x="146" y="58" fontSize="8.5" fill="var(--text-3)" fontFamily="var(--font-mono)">
        order.created
      </text>
      <text x="146" y="104" fontSize="8.5" fill="var(--text-3)" fontFamily="var(--font-mono)">
        order.*.shipped
      </text>
      <text x="146" y="172" fontSize="8.5" fill="var(--warn)" fontFamily="var(--font-mono)">
        unroutable
      </text>
      <text x="362" y="185" fontSize="8.5" fill="var(--err)" fontFamily="var(--font-mono)">
        dlx
      </text>
      {/* dimension line */}
      <g stroke="var(--text-3)" strokeWidth="0.75">
        <path d="M20 284 H330" />
        <path d="M20 279 V289 M330 279 V289" />
      </g>
      <text
        x="175"
        y="280"
        fontSize="8"
        textAnchor="middle"
        fill="var(--text-3)"
        fontFamily="var(--font-mono)"
      >
        vhost: shop
      </text>
    </svg>
  );
}
