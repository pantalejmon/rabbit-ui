import type { Node } from '@rabbit-ui/core/management/resources.dto';
import { fmtBytes, fmtDuration, fmtInt, pct } from '@platform/format/format.util';
import { Badge } from '@platform/ui/Badge';
import { Meter } from '@platform/ui/Meter';
import { Skeleton } from '@platform/ui/Skeleton';
import { StatusDot } from '@platform/ui/StatusDot';
import type { JSX } from 'react';

const MEMORY_WARN_PCT = 60;
const MEMORY_ERR_PCT = 80;
const FD_WARN_PCT = 70;
const FD_ERR_PCT = 90;
/** The disk meter spans 4× the alarm limit, so the limit sits at a quarter of the track. */
const DISK_SCALE_FACTOR = 4;
const DISK_LIMIT_PCT = 100 / DISK_SCALE_FACTOR;

export function NodesTable({ nodes }: { nodes: Node[] | undefined }): JSX.Element {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Node</th>
            <th>Memory</th>
            <th>Free disk</th>
            <th>File descriptors</th>
            <th className="r">Uptime</th>
          </tr>
        </thead>
        <tbody>
          {(nodes ?? []).map((node) => (
            <NodeRow key={node.name} node={node} />
          ))}
          {!nodes && (
            <tr>
              <td colSpan={5}>
                <Skeleton width="40%" />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function NodeRow({ node }: { node: Node }) {
  const memory = pct(node.mem_used, node.mem_limit);
  const fd = pct(node.fd_used, node.fd_total);
  const diskScale = node.disk_free_limit ? node.disk_free_limit * DISK_SCALE_FACTOR : undefined;
  const disk =
    diskScale && node.disk_free !== undefined
      ? Math.min(100, (node.disk_free / diskScale) * 100)
      : undefined;
  const alarm = node.mem_alarm || node.disk_free_alarm;
  return (
    <tr>
      <td>
        <span className="cell-primary">
          <StatusDot
            tone={!node.running ? 'err' : alarm ? 'warn' : 'ok'}
            label={node.running ? 'Running' : 'Stopped'}
          />
          <span className="mono nowrap">{node.name}</span>
          {node.type && <Badge>{node.type}</Badge>}
          {alarm && <Badge tone="err">Alarm</Badge>}
        </span>
      </td>
      <td>
        <Meter
          percent={memory}
          level={level(memory, MEMORY_WARN_PCT, MEMORY_ERR_PCT)}
          label={`${fmtBytes(node.mem_used)} of ${fmtBytes(node.mem_limit)}`}
        />
      </td>
      <td>
        <Meter
          percent={disk}
          limitPercent={diskScale ? DISK_LIMIT_PCT : undefined}
          level={node.disk_free_alarm ? 'err' : 'ok'}
          label={fmtBytes(node.disk_free)}
        />
      </td>
      <td>
        <Meter
          percent={fd}
          level={level(fd, FD_WARN_PCT, FD_ERR_PCT)}
          label={`${fmtInt(node.fd_used)} of ${fmtInt(node.fd_total)}`}
        />
      </td>
      <td className="r num nowrap">{fmtDuration(node.uptime)}</td>
    </tr>
  );
}

function level(
  percent: number | undefined,
  warn: number,
  err: number,
): 'ok' | 'warn' | 'err' | undefined {
  if (percent === undefined) {
    return undefined;
  }
  if (percent >= err) {
    return 'err';
  }
  return percent >= warn ? 'warn' : undefined;
}
