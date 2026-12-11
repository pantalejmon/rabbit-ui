const nf = new Intl.NumberFormat('en-US');

/** 1234567 → "1 234 567" (thin spaces read better in mono). */
export function fmtInt(n: number | undefined | null): string {
  if (n === undefined || n === null || Number.isNaN(n)) {
    return '—';
  }
  return nf.format(Math.round(n)).replace(/,/g, ' ');
}

/** Compact form for stat tiles: 12.4k, 3.1M. */
export function fmtCompact(n: number | undefined | null): { value: string; unit: string } {
  if (n === undefined || n === null) {
    return { value: '—', unit: '' };
  }
  const abs = Math.abs(n);
  if (abs < 10_000) {
    return { value: fmtInt(n), unit: '' };
  }
  if (abs < 1_000_000) {
    return { value: (n / 1000).toFixed(abs < 100_000 ? 1 : 0), unit: 'k' };
  }
  if (abs < 1_000_000_000) {
    return { value: (n / 1e6).toFixed(1), unit: 'M' };
  }
  return { value: (n / 1e9).toFixed(1), unit: 'G' };
}

const UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];

export function fmtBytes(n: number | undefined | null): string {
  if (n === undefined || n === null) {
    return '—';
  }
  let v = n;
  let i = 0;
  while (Math.abs(v) >= 1024 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 || v >= 100 ? 0 : 1)} ${UNITS[i]}`;
}

/** Milliseconds → "3d 04h", "5h 12m", "42s". */
export function fmtDuration(ms: number | undefined | null): string {
  if (ms === undefined || ms === null) {
    return '—';
  }
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (x: number) => String(x).padStart(2, '0');
  if (d > 0) {
    return `${d}d ${pad(h)}h`;
  }
  if (h > 0) {
    return `${h}h ${pad(m)}m`;
  }
  if (m > 0) {
    return `${m}m ${pad(s % 60)}s`;
  }
  return `${s}s`;
}

export function fmtRate(r: number | undefined | null): string {
  if (r === undefined || r === null) {
    return '—';
  }
  if (r === 0) {
    return '0/s';
  }
  if (r < 10) {
    return `${r.toFixed(1)}/s`;
  }
  return `${fmtInt(r)}/s`;
}

/** Date and time, for events that may be days apart. */
export function fmtDateTime(d: Date | number | string): string {
  return new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });
}

export function fmtTime(d: Date | number): string {
  return new Date(d).toLocaleTimeString('en-GB', { hour12: false });
}

export function pct(used: number | undefined, total: number | undefined): number | undefined {
  if (!used || !total) {
    return undefined;
  }
  return Math.min(100, (used / total) * 100);
}

const NATURAL = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Orders names as people read them: `q2` before `q10`, case-insensitively. */
export function naturalCompare(a: string, b: string): number {
  return NATURAL.compare(a, b);
}
