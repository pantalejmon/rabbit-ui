import type { Definitions, Exchange } from '../management/resources.js';

/**
 * RabbitMQ 4.2+ leaves internal exchanges out of a definitions export but keeps their bindings,
 * so the file no longer imports (docs/compatibility.md#topology-editing). Puts back those the
 * exchange list (`listed`, the same vhost or all of them) has and the export lacks, in the
 * export's format: a per-vhost export carries no `vhost` field. Built-in `amq.*` exchanges stay
 * out, as in every export.
 */
export function withInternalExchanges(
  defs: Definitions,
  listed: readonly Exchange[],
  perVhost: boolean,
): Definitions {
  const key = (vhost: string | undefined, name: string) => `${vhost ?? ''}\0${name}`;
  const exported = new Set(
    (defs.exchanges ?? []).map((e) => key(perVhost ? undefined : e.vhost, e.name)),
  );
  const missing = listed
    .filter((e) => e.internal && !e.name.startsWith('amq.'))
    .filter((e) => !exported.has(key(perVhost ? undefined : e.vhost, e.name)))
    .map((e) => ({
      name: e.name,
      ...(perVhost ? {} : { vhost: e.vhost }),
      type: e.type,
      durable: e.durable,
      auto_delete: e.auto_delete,
      internal: true,
      arguments: e.arguments ?? {},
    }));
  if (missing.length === 0) {
    return defs;
  }
  return {
    ...defs,
    exchanges: [...(defs.exchanges ?? []), ...missing] as Definitions['exchanges'],
  };
}
