import type { Definitions, Exchange } from '../management/resources.dto.js';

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
    (defs.exchanges ?? []).map((exchange) =>
      key(perVhost ? undefined : exchange.vhost, exchange.name),
    ),
  );
  const missing = listed
    .filter((exchange) => exchange.internal && !exchange.name.startsWith('amq.'))
    .filter((exchange) => !exported.has(key(perVhost ? undefined : exchange.vhost, exchange.name)))
    .map((exchange) => ({
      name: exchange.name,
      ...(perVhost ? {} : { vhost: exchange.vhost }),
      type: exchange.type,
      durable: exchange.durable,
      auto_delete: exchange.auto_delete,
      internal: true,
      arguments: exchange.arguments ?? {},
    }));
  if (missing.length === 0) {
    return defs;
  }
  return {
    ...defs,
    exchanges: [...(defs.exchanges ?? []), ...missing] as Definitions['exchanges'],
  };
}
