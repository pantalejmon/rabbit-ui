import { downloadBlob } from '@platform/files/download.util';
import { fmtDateTime } from '@platform/format/format.util';
import type { TopologyEdge } from '@rabbit-ui/core/topology/model.dto';
import { ImageDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useConnections } from '@platform/connections/useConnections';
import type { StatsStore } from '../live/stats.store';
import { readStyle } from './read-style.logic';
import { buildScene } from './scene.logic';
import { scenePng } from './scene-png.logic';
import { sceneSvg } from './scene-svg.logic';
import type { GraphNode } from '../canvas/node-model.dto';
import type { JSX } from 'react';

type Format = 'png' | 'svg';

/** `rabbit-ui-local-a-shop-2026-12-04T14-05.png` – safe on every file system. */
function fileName(connId: string, vhost: string, format: Format): string {
  const stamp = new Date().toISOString().slice(0, 16).replace(/:/g, '-');
  const safe = (name: string) => name.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'root';
  return `rabbit-ui-${safe(connId)}-${safe(vhost)}-${stamp}.${format}`;
}

/** Saves the graph as it is shown – filters, grouping, focus and dragged positions included. */
export function ExportMenu({
  connId,
  vhost,
  nodes,
  edges,
  store,
}: {
  connId: string;
  vhost: string;
  nodes: readonly GraphNode[];
  edges: readonly TopologyEdge[];
  store: StatsStore;
}): JSX.Element {
  /** The menu, or the reason the last export failed – both close on Escape and outside clicks. */
  const [popover, setPopover] = useState<'menu' | { problem: string } | null>(null);
  const open = popover !== null;
  const root = useRef<HTMLDivElement>(null);
  const connections = useConnections();
  const connectionName =
    connections.data?.find((connection) => connection.id === connId)?.name ?? connId;

  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setPopover(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPopover(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const save = async (format: Format) => {
    setPopover(null);
    const style = readStyle(root.current?.closest<HTMLElement>('.topo') ?? document.body);
    try {
      const scene = buildScene({
        nodes,
        edges,
        stats: (id) => store.get(id),
        title: `${connectionName} · ${vhost} · ${fmtDateTime(new Date())}`,
        style,
      });
      const blob =
        format === 'svg'
          ? new Blob([sceneSvg(scene)], { type: 'image/svg+xml' })
          : await scenePng(scene);
      downloadBlob(fileName(connId, vhost, format), blob);
    } catch (error) {
      setPopover({ problem: `Export failed: ${(error as Error).message}` });
    } finally {
      style.dispose();
    }
  };

  return (
    <div className="select" ref={root}>
      <button
        className="btn btn--ghost btn--icon btn--sm"
        aria-haspopup="menu"
        aria-expanded={popover === 'menu'}
        aria-label="Export image"
        title="Save the graph as shown as an image"
        disabled={nodes.length === 0}
        onClick={() => setPopover(popover === 'menu' ? null : 'menu')}
      >
        <ImageDown />
      </button>
      {popover !== null && popover !== 'menu' && (
        <div className="menu menu--end menu--message" role="alert">
          {popover.problem}
        </div>
      )}
      {popover === 'menu' && (
        <div className="menu menu--end" role="menu">
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            onClick={() => void save('png')}
          >
            <span />
            <span>
              PNG<small>For chats, tickets and incident reports</small>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            onClick={() => void save('svg')}
          >
            <span />
            <span>
              SVG<small>Sharp at any size, text stays editable – for docs and slides</small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
