import { Logo } from '@platform/ui/Logo';
import { allows } from '@rabbit-ui/core/platform/access.logic';
import { BookOpen, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useSession } from '@platform/auth/useSession';
import { useMeta } from '@platform/connections/useMeta';
import {
  AUDIT_SECTION,
  BROKER_SECTIONS,
  CONNECTIONS_SECTION,
  REPOSITORY_URL,
  sectionHref,
} from './navigation.logic';
import type { Section } from './navigation.dto';
import { useSettings } from './useSettings';
import type { JSX } from 'react';

export function Sidebar({
  connId,
  canCollapse,
  extra,
}: {
  connId: string | undefined;
  canCollapse: boolean;
  extra?: ReactNode;
}): JSX.Element {
  const { railCollapsed, setRailCollapsed } = useSettings();
  const meta = useMeta();
  const role = useSession().data?.role;
  const [location] = useLocation();

  return (
    <nav className="rail" aria-label="Main">
      <Link href="/" className="rail__brand" aria-label="rabbit-ui home">
        <Logo />
        <span className="rail__brand-text">
          rabbit-ui {meta.data && <span className="rail__brand-version">{meta.data.version}</span>}
        </span>
      </Link>
      <div className="rail__nav">
        <div className="rail__group">
          <div className="rail__group-label">Broker</div>
          {BROKER_SECTIONS.map((section) => (
            <RailItem
              key={section.id}
              section={section}
              href={connId ? sectionHref(connId, section.id) : '/connections'}
              active={!!connId && location.startsWith(sectionHref(connId, section.id))}
              disabled={!connId}
            />
          ))}
        </div>
        {extra}
        <div className="rail__group">
          <div className="rail__group-label">Settings</div>
          <RailItem
            section={CONNECTIONS_SECTION}
            href="/connections"
            active={location.startsWith('/connections')}
          />
          {role !== undefined && allows(role, 'audit.read') && (
            <RailItem
              section={AUDIT_SECTION}
              href="/audit"
              active={location.startsWith('/audit')}
            />
          )}
        </div>
      </div>
      <div className="rail__footer">
        <a
          className="btn btn--ghost btn--icon btn--sm"
          href={REPOSITORY_URL}
          target="_blank"
          rel="noreferrer"
          aria-label="Documentation and source"
          title="Documentation and source"
        >
          <BookOpen />
        </a>
        <span className="rail__footer-extra" style={{ flex: 1 }} />
        {canCollapse && (
          <button
            className="btn btn--ghost btn--icon btn--sm"
            onClick={() => setRailCollapsed(!railCollapsed)}
            aria-label={railCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            title={railCollapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {railCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        )}
      </div>
    </nav>
  );
}

function RailItem({
  section,
  href,
  active,
  disabled,
}: {
  section: Section;
  href: string;
  active: boolean;
  disabled?: boolean;
}) {
  const Icon = section.icon;
  return (
    <Link
      href={href}
      className="rail__item"
      aria-current={active ? 'page' : undefined}
      aria-disabled={disabled ? 'true' : undefined}
      title={section.label}
    >
      <Icon />
      <span className="rail__label">{section.label}</span>
    </Link>
  );
}
