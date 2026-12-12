import {
  diffDefinitions,
  selectDefinitions,
  withVhost,
} from '@rabbit-ui/core/definitions/diff.logic';
import type { DiffItem } from '@rabbit-ui/core/definitions/diff.dto';
import { redactUris } from '@rabbit-ui/core/definitions/compare.logic';
import type { TopologySnapshot } from '@rabbit-ui/core/definitions/compare.dto';
import { withInternalExchanges } from '@rabbit-ui/core/definitions/internal-exchanges.logic';
import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import type {
  Definitions,
  Policy,
  RuntimeParameter,
} from '@rabbit-ui/core/management/resources.dto';
import { ValidationError } from '../../platform/http/validation.error.js';
import type { WriteGuard } from '../../platform/write.guard.js';
import type { ConnectionRegistry } from '../connections/connection.registry.js';
import type { Caller } from '../../platform/auth/caller.dto.js';

/** The fields a definitions export has – the list endpoints return many more. */
const EXCHANGE_COLUMNS = [
  'name',
  'vhost',
  'type',
  'durable',
  'auto_delete',
  'internal',
  'arguments',
];
const QUEUE_COLUMNS = ['name', 'vhost', 'durable', 'auto_delete', 'exclusive', 'arguments'];

export class DefinitionsService {
  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly guard: WriteGuard,
  ) {}

  /** Admins only: an export holds every broker user's password hash. */
  export(caller: Caller, connId: string, vhost: string | undefined): Promise<Definitions> {
    this.guard.assertAllowed(caller, connId, 'definitions.export');
    return this.brokerExport(caller, connId, vhost);
  }

  /**
   * The broker's export with the internal exchanges RabbitMQ 4.2+ leaves out put back, so it
   * imports again and compares with files from older brokers (docs/compatibility.md).
   */
  private async brokerExport(
    caller: Caller,
    connId: string,
    vhost: string | undefined,
  ): Promise<Definitions> {
    const client = this.registry.client(connId, caller);
    const [defs, exchanges] = await Promise.all([
      client.definitions(vhost),
      client.exchanges(vhost, { columns: EXCHANGE_COLUMNS }),
    ]);
    return withInternalExchanges(defs, exchanges, vhost !== undefined);
  }

  /**
   * The topology part of a definitions export, read from the list endpoints so it needs no
   * `administrator` tag and no admin role (docs/editing.md#compare). Passwords in parameter
   * URIs are masked; users and permissions are not included.
   */
  async snapshot(
    caller: Caller,
    connId: string,
    vhost: string | undefined,
  ): Promise<TopologySnapshot> {
    const client = this.registry.client(connId, caller);
    const notes: string[] = [];
    const optional =
      <TItem>(note: string) =>
      (error: unknown): TItem[] => {
        if (
          isManagementApiError(error) &&
          ['forbidden', 'unauthorized', 'not_found'].includes(error.kind)
        ) {
          notes.push(note);
          return [];
        }
        throw error;
      };
    const [exchanges, queues, bindings, policies, parameters] = await Promise.all([
      client.exchanges(vhost, { columns: EXCHANGE_COLUMNS }),
      client.queues(vhost, { columns: QUEUE_COLUMNS }),
      client.bindings(vhost),
      client
        .policies(vhost)
        .catch(optional<Policy>('Policies are left out – this broker user may not read them.')),
      client
        .allParameters()
        .catch(
          optional<RuntimeParameter>(
            'Runtime parameters (shovels, federation) are left out – reading them requires the "policymaker" tag.',
          ),
        ),
    ]);
    return {
      definitions: {
        exchanges,
        // exclusive queues belong to a connection and are never part of a definitions export
        queues: queues
          .filter((queue) => queue.exclusive !== true)
          .map(({ exclusive: _exclusive, ...exported }) => exported),
        bindings: bindings.map(({ properties_key: _propertiesKey, ...binding }) => binding),
        policies,
        parameters: parameters
          .filter((parameter) => vhost === undefined || parameter.vhost === vhost)
          .map((parameter) => ({ ...parameter, value: redactUris(parameter.value) })),
      },
      notes,
    };
  }

  /** Per-vhost exports omit the `vhost` field – fill it in on both sides so they compare. */
  async preview(
    caller: Caller,
    connId: string,
    incoming: Definitions,
    vhost: string | undefined,
  ): Promise<DiffItem[]> {
    this.guard.assertAllowed(caller, connId, 'definitions.export');
    const current = await this.brokerExport(caller, connId, vhost);
    const fill = (definitions: Definitions) =>
      vhost ? withVhost(definitions, vhost) : definitions;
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
      (total: number, section) => total + (Array.isArray(section) ? section.length : 0),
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
