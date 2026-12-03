import {
  diffDefinitions,
  selectDefinitions,
  withVhost,
  type DiffItem,
} from '@rabbit-ui/core/definitions/diff';
import type { Definitions } from '@rabbit-ui/core/management/resources';
import { ValidationError } from '../../platform/http/validation.js';
import type { WriteGuard } from '../../platform/write-guard.js';
import type { Caller } from '../../platform/auth/caller.js';
import type { ConnectionRegistry } from '../connections/connection-registry.js';

export class DefinitionsService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  /** Admins only: an export holds every broker user's password hash. */
  export(caller: Caller, connId: string, vhost: string | undefined): Promise<Definitions> {
    this.guard.assertAllowed(caller, connId, 'definitions.export');
    return this.registry.client(connId, caller).definitions(vhost);
  }

  /** Per-vhost exports omit the `vhost` field – fill it in on both sides so they compare. */
  async preview(
    caller: Caller,
    connId: string,
    incoming: Definitions,
    vhost: string | undefined,
  ): Promise<DiffItem[]> {
    this.guard.assertAllowed(caller, connId, 'definitions.export');
    const current = await this.registry.client(connId, caller).definitions(vhost);
    const fill = (d: Definitions) => (vhost ? withVhost(d, vhost) : d);
    return diffDefinitions(fill(incoming), fill(current));
  }

  /** Imports the selected items (`kind:key`), or everything when `selected` is undefined. */
  async import(
    caller: Caller,
    connId: string,
    incoming: Definitions,
    vhost: string | undefined,
    selected: readonly string[] | undefined,
  ): Promise<number> {
    const all = vhost ? withVhost(incoming, vhost) : incoming;
    const defs = selected ? selectDefinitions(all, new Set(selected)) : all;
    const count = Object.values(defs).reduce(
      (n: number, v) => n + (Array.isArray(v) ? v.length : 0),
      0,
    );
    if (count === 0) {
      throw new ValidationError([{ path: 'selected', message: 'Nothing selected to import' }]);
    }
    await this.guard.write(
      caller,
      connId,
      'definitions.import',
      { vhost: vhost ?? '(cluster)', items: count },
      () => this.registry.client(connId, caller).importDefinitions(defs, vhost),
    );
    return count;
  }
}
