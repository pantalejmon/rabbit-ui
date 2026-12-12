const nf = new Intl.NumberFormat('en-US');

/** 1234567 → "1 234 567" (thin spaces read better in mono). */
export function fmtInt(count: number | undefined | null): string {
  if (count === undefined || count === null || Number.isNaN(count)) {
    return '—';
  }
  return nf.format(Math.round(count)).replace(/,/g, ' ');
}

/** Compact form for stat tiles: 12.4k, 3.1M. */
export function fmtCompact(count: number | undefined | null): { value: string; unit: string } {
  if (count === undefined || count === null) {
    return { value: '—', unit: '' };
  }
  const abs = Math.abs(count);
  if (abs < 10_000) {
    return { value: fmtInt(count), unit: '' };
  }
  if (abs < 1_000_000) {
    return { value: (count / 1000).toFixed(abs < 100_000 ? 1 : 0), unit: 'k' };
  }
  if (abs < 1_000_000_000) {
    return { value: (count / 1e6).toFixed(1), unit: 'M' };
  }
  return { value: (count / 1e9).toFixed(1), unit: 'G' };
}

const UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];

export function fmtBytes(bytes: number | undefined | null): string {
  if (bytes === undefined || bytes === null) {
    return '—';
  }
  let scaled = bytes;
  let unitIndex = 0;
  while (Math.abs(scaled) >= 1024 && unitIndex < UNITS.length - 1) {
    scaled /= 1024;
    unitIndex++;
  }
  return `${scaled.toFixed(unitIndex === 0 || scaled >= 100 ? 0 : 1)} ${UNITS[unitIndex]}`;
}

/** Milliseconds → "3d 04h", "5h 12m", "42s". */
export function fmtDuration(ms: number | undefined | null): string {
  if (ms === undefined || ms === null) {
    return '—';
  }
  const seconds = Math.floor(ms / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const pad = (part: number) => String(part).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}h`;
  }
  if (hours > 0) {
    return `${hours}h ${pad(minutes)}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${pad(seconds % 60)}s`;
  }
  return `${seconds}s`;
}

export function fmtRate(rate: number | undefined | null): string {
  if (rate === undefined || rate === null) {
    return '—';
  }
  if (rate === 0) {
    return '0/s';
  }
  if (rate < 10) {
    return `${rate.toFixed(1)}/s`;
  }
  return `${fmtInt(rate)}/s`;
}

/** Date and time, for events that may be days apart. */
export function fmtDateTime(date: Date | number | string): string {
  return new Date(date).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });
}

export function fmtTime(date: Date | number): string {
  return new Date(date).toLocaleTimeString('en-GB', { hour12: false });
}

export function pct(used: number | undefined, total: number | undefined): number | undefined {
  if (!used || !total) {
    return undefined;
  }
  return Math.min(100, (used / total) * 100);
}

const NATURAL = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Orders names as people read them: `q2` before `q10`, case-insensitively. */
export function naturalCompare(left: string, right: string): number {
  return NATURAL.compare(left, right);
}
