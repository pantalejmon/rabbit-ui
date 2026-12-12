import { withVhost } from '@rabbit-ui/core/definitions/diff.logic';
import type { Definitions } from '@rabbit-ui/core/management/resources.dto';

/** All virtual hosts of a broker or file – a whole-cluster comparison. */
export const ALL_VHOSTS = '';
/** The vhost of a per-vhost export, which does not record its name. */
export const FILE_VHOST = '(this file)';

/** One side of a comparison: a vhost (or all) of a saved connection, or a definitions file. */
export type CompareSource =
  | { type: 'connection'; connId: string; vhost: string }
  | { type: 'file'; name: string; definitions: Definitions; vhost: string };

/** The vhosts a definitions file covers; `FILE_VHOST` when it is a per-vhost export. */
export function fileVhosts(defs: Definitions): string[] {
  const names = new Set<string>();
  let unnamed = false;
  for (const list of [defs.exchanges, defs.queues, defs.bindings, defs.policies, defs.parameters]) {
    for (const resource of (list ?? []) as Array<{ vhost?: string }>) {
      if (resource.vhost === undefined) {
        unnamed = true;
      } else {
        names.add(resource.vhost);
      }
    }
  }
  return [...(unnamed ? [FILE_VHOST] : []), ...[...names].sort()];
}

/** A file's definitions with the vhost a per-vhost export lacks filled in. */
export function fileDefinitions(defs: Definitions): Definitions {
  return withVhost(defs, FILE_VHOST);
}

/** How a side is named in the result, e.g. `Production, vhost shop` or `export.json`. */
export function sourceName(source: CompareSource, connectionName: (id: string) => string): string {
  const where =
    source.vhost === ALL_VHOSTS
      ? 'all virtual hosts'
      : source.vhost === FILE_VHOST
        ? undefined
        : `virtual host ${source.vhost}`;
  const what = source.type === 'connection' ? connectionName(source.connId) : source.name;
  return where ? `${what}, ${where}` : what;
}
