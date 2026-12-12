import type { FederationLink } from '@rabbit-ui/core/management/resources.dto';
import type { Tone } from '@platform/ui/tone.dto';

const TONE: Record<string, Tone> = { running: 'ok', starting: 'warn', error: 'err' };
const LABEL: Record<string, string> = {
  running: 'Running',
  starting: 'Starting',
  error: 'Error',
  shutdown: 'Shut down',
};

/** Tone of a link status, also for the graph's federation edges. */
export const linkStatusTone = (status: string): Tone => TONE[status] ?? 'off';
export const linkTone = (link: FederationLink): Tone => linkStatusTone(link.status);
export const linkLabel = (link: FederationLink): string => LABEL[link.status] ?? link.status;

/** What a link federates locally, e.g. `exchange orders`. */
export const linkTarget = (link: FederationLink): { kind: string; name: string } =>
  link.type === 'queue'
    ? { kind: 'Queue', name: link.queue ?? '' }
    : { kind: 'Exchange', name: link.exchange ?? '' };

/** The worst state among an upstream's links, for one dot in a table cell. */
export function linksSummary(links: readonly FederationLink[]): {
  tone: Tone;
  text: string;
} {
  if (links.length === 0) {
    return { tone: 'off', text: 'No links' };
  }
  const failing = links.filter((link) => link.status === 'error').length;
  const running = links.filter((link) => link.status === 'running').length;
  if (failing > 0) {
    return { tone: 'err', text: `${failing} of ${links.length} failing` };
  }
  if (running < links.length) {
    return { tone: 'warn', text: `${running} of ${links.length} running` };
  }
  return { tone: 'ok', text: `${links.length} running` };
}
