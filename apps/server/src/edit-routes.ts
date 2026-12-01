import {
  diffDefinitions,
  isManagementApiError,
  queueArguments,
  selectDefinitions,
  withVhost,
  validateExchange,
  validateQueue,
  type Definitions,
  type EditIssue,
  type Policy,
} from '@rabbit-ui/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { RegistryError, type ConnectionRegistry } from './connections.js';
import type { WriteGuard } from './guard.js';
import { parse, ValidationError } from './problems.js';

const args = z.record(z.string(), z.unknown()).default({});

const exchangeBody = z.object({
  type: z.string().min(1),
  durable: z.boolean().default(true),
  autoDelete: z.boolean().default(false),
  internal: z.boolean().default(false),
  arguments: args,
});

const queueBody = z.object({
  type: z.enum(['classic', 'quorum', 'stream']).default('classic'),
  durable: z.boolean().default(true),
  autoDelete: z.boolean().default(false),
  arguments: args,
});

const bindingBody = z.object({
  vhost: z.string(),
  source: z.string(),
  destinationType: z.enum(['queue', 'exchange']),
  destination: z.string().min(1),
  routingKey: z.string().default(''),
  arguments: args,
});

const bindingDeleteQuery = z.object({
  vhost: z.string(),
  source: z.string(),
  destinationType: z.enum(['queue', 'exchange']),
  destination: z.string().min(1),
  propertiesKey: z.string(),
});

const policyBody = z.object({
  pattern: z.string().min(1),
  'apply-to': z
    .enum(['all', 'queues', 'exchanges', 'classic_queues', 'quorum_queues', 'streams'])
    .default('queues'),
  priority: z.number().int().default(0),
  definition: z.record(z.string(), z.unknown()),
});

const flag = (v: unknown) => v === '1' || v === 'true';

type ObjParams = { id: string; vhost: string; name: string };

function rejectIssues(issues: EditIssue[]) {
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length)
    throw new ValidationError(errors.map((i) => ({ path: i.field, message: i.message })));
}

/** Throws 409 when the object exists – PUT would silently succeed or fail with PRECONDITION_FAILED. */
async function assertAbsent(probe: () => Promise<unknown>, what: string) {
  try {
    await probe();
  } catch (e) {
    if (isManagementApiError(e) && e.kind === 'not_found') return;
    throw e;
  }
  throw new RegistryError('conflict', `${what} already exists`);
}

export function registerEditRoutes(
  app: FastifyInstance,
  registry: ConnectionRegistry,
  guard: WriteGuard,
) {
  const c = (id: string) => registry.client(id);

  // ------------------------------------------------------------- exchanges

  app.put<{ Params: ObjParams }>(
    '/api/connections/:id/exchanges/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      const b = parse(exchangeBody, req.body);
      rejectIssues(validateExchange({ name, ...b }));
      guard.assertWritable(id);
      await assertAbsent(() => c(id).exchange(vhost, name), `Exchange "${name}"`);
      await guard.write(id, 'exchange.create', { vhost, name, type: b.type }, () =>
        c(id).createExchange(vhost, name, {
          type: b.type,
          durable: b.durable,
          auto_delete: b.autoDelete,
          internal: b.internal,
          arguments: b.arguments,
        }),
      );
      reply.code(201);
      return { ok: true };
    },
  );

  app.delete<{ Params: ObjParams; Querystring: { ifUnused?: string } }>(
    '/api/connections/:id/exchanges/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await guard.write(id, 'exchange.delete', { vhost, name }, () =>
        c(id).deleteExchange(vhost, name, { ifUnused: flag(req.query.ifUnused) }),
      );
      reply.code(204);
    },
  );

  // ---------------------------------------------------------------- queues

  app.put<{ Params: ObjParams }>('/api/connections/:id/queues/:vhost/:name', async (req, reply) => {
    const { id, vhost, name } = req.params;
    const b = parse(queueBody, req.body);
    const input = { name, ...b };
    rejectIssues(validateQueue(input));
    guard.assertWritable(id);
    await assertAbsent(() => c(id).queue(vhost, name), `Queue "${name}"`);
    await guard.write(id, 'queue.create', { vhost, name, type: b.type }, () =>
      c(id).createQueue(vhost, name, {
        durable: b.durable,
        auto_delete: b.autoDelete,
        arguments: queueArguments(input),
      }),
    );
    reply.code(201);
    return { ok: true };
  });

  app.delete<{ Params: ObjParams; Querystring: { ifEmpty?: string; ifUnused?: string } }>(
    '/api/connections/:id/queues/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await guard.write(id, 'queue.delete', { vhost, name }, () =>
        c(id).deleteQueue(vhost, name, {
          ifEmpty: flag(req.query.ifEmpty),
          ifUnused: flag(req.query.ifUnused),
        }),
      );
      reply.code(204);
    },
  );

  app.delete<{ Params: ObjParams }>(
    '/api/connections/:id/queues/:vhost/:name/contents',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      await guard.write(id, 'queue.purge', { vhost, name }, () => c(id).purgeQueue(vhost, name));
      reply.code(204);
    },
  );

  // -------------------------------------------------------------- bindings

  app.post<{ Params: { id: string } }>('/api/connections/:id/bindings', async (req, reply) => {
    const { id } = req.params;
    const b = parse(bindingBody, req.body);
    if (b.source === '')
      throw new ValidationError([
        { path: 'source', message: 'The default exchange cannot be bound explicitly' },
      ]);
    if (b.destinationType === 'exchange' && b.destination === b.source) {
      throw new ValidationError([
        { path: 'destination', message: 'An exchange cannot be bound to itself' },
      ]);
    }
    await guard.write(
      id,
      'binding.create',
      { vhost: b.vhost, source: b.source, destination: b.destination, routingKey: b.routingKey },
      () =>
        c(id).createBinding(b.vhost, b.source, b.destinationType, b.destination, {
          routing_key: b.routingKey,
          arguments: b.arguments,
        }),
    );
    reply.code(201);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/api/connections/:id/bindings', async (req, reply) => {
    const { id } = req.params;
    const q = parse(bindingDeleteQuery, req.query);
    await guard.write(id, 'binding.delete', q, () =>
      c(id).deleteBinding(q.vhost, q.source, q.destinationType, q.destination, q.propertiesKey),
    );
    reply.code(204);
  });

  // -------------------------------------------------------------- policies

  app.get<{ Params: { id: string }; Querystring: { vhost?: string } }>(
    '/api/connections/:id/policies',
    async (req) => {
      const vhost = req.query.vhost || undefined;
      const unavailable = (e: unknown) =>
        isManagementApiError(e) && ['forbidden', 'unauthorized'].includes(e.kind);
      const [policies, operatorPolicies] = await Promise.all([
        c(req.params.id).policies(vhost),
        c(req.params.id)
          .operatorPolicies(vhost)
          .catch((e: unknown) => {
            if (unavailable(e)) return undefined;
            throw e;
          }),
      ]);
      return {
        policies,
        operatorPolicies: operatorPolicies ?? [],
        operatorAvailable: operatorPolicies !== undefined,
      };
    },
  );

  app.put<{ Params: ObjParams; Querystring: { operator?: string } }>(
    '/api/connections/:id/policies/:vhost/:name',
    async (req) => {
      const { id, vhost, name } = req.params;
      const b = parse(policyBody, req.body) as Omit<Policy, 'name' | 'vhost'>;
      try {
        new RegExp(b.pattern);
      } catch (e) {
        throw new ValidationError([
          { path: 'pattern', message: `Invalid regular expression: ${(e as Error).message}` },
        ]);
      }
      const operator = flag(req.query.operator);
      await guard.write(
        id,
        operator ? 'operator-policy.set' : 'policy.set',
        { vhost, name, pattern: b.pattern },
        () => c(id).setPolicy(vhost, name, b, operator),
      );
      return { ok: true };
    },
  );

  app.delete<{ Params: ObjParams; Querystring: { operator?: string } }>(
    '/api/connections/:id/policies/:vhost/:name',
    async (req, reply) => {
      const { id, vhost, name } = req.params;
      const operator = flag(req.query.operator);
      await guard.write(
        id,
        operator ? 'operator-policy.delete' : 'policy.delete',
        { vhost, name },
        () => c(id).deletePolicy(vhost, name, operator),
      );
      reply.code(204);
    },
  );

  // ----------------------------------------------------------- definitions

  app.get<{ Params: { id: string }; Querystring: { vhost?: string } }>(
    '/api/connections/:id/definitions',
    async (req) => c(req.params.id).definitions(req.query.vhost || undefined),
  );

  const importBody = z.object({
    vhost: z.string().optional(),
    definitions: z.record(z.string(), z.unknown()),
    /** `kind:key` of the items to import; all when omitted. */
    selected: z.array(z.string()).optional(),
  });

  app.post<{ Params: { id: string } }>('/api/connections/:id/definitions/preview', async (req) => {
    const b = parse(importBody, req.body);
    const current = await c(req.params.id).definitions(b.vhost || undefined);
    const fill = (d: Definitions) => (b.vhost ? withVhost(d, b.vhost) : d);
    return { items: diffDefinitions(fill(b.definitions as Definitions), fill(current)) };
  });

  app.post<{ Params: { id: string } }>('/api/connections/:id/definitions/import', async (req) => {
    const b = parse(importBody, req.body);
    const all = b.vhost
      ? withVhost(b.definitions as Definitions, b.vhost)
      : (b.definitions as Definitions);
    const defs = b.selected ? selectDefinitions(all, new Set(b.selected)) : all;
    const count = Object.values(defs).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
    if (count === 0)
      throw new ValidationError([{ path: 'selected', message: 'Nothing selected to import' }]);
    await guard.write(
      req.params.id,
      'definitions.import',
      { vhost: b.vhost ?? '(cluster)', items: count },
      () => c(req.params.id).importDefinitions(defs, b.vhost || undefined),
    );
    return { ok: true, imported: count };
  });
}
