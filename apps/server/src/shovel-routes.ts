import {
  hasErrors,
  isManagementApiError,
  mergeShovels,
  restoreMaskedPasswords,
  shovelFormFromValue,
  validateShovel,
  type ShovelCheckRequest,
  type ShovelListResponse,
  type ShovelSaveRequest,
  type ShovelStatus,
  type ShovelValue,
} from '@rabbit-ui/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ConnectionRegistry } from './connections.js';
import type { WriteGuard } from './guard.js';
import { parse, ValidationError } from './problems.js';
import { checkShovel } from './shovel-check.js';

type Params = { id: string; vhost: string; name: string };

const saveSchema = z.object({ value: z.record(z.string(), z.unknown()) });
const checkSchema = z.object({
  vhost: z.string(),
  name: z.string().optional(),
  value: z.record(z.string(), z.unknown()),
});

/** "Not permitted / not installed" – degrade instead of failing the whole list. */
function isUnavailable(e: unknown) {
  return isManagementApiError(e) && ['forbidden', 'unauthorized', 'not_found'].includes(e.kind);
}

export function registerShovelRoutes(
  app: FastifyInstance,
  registry: ConnectionRegistry,
  guard: WriteGuard,
) {
  const assertWritable = (id: string) => guard.assertWritable(id);

  app.get<{ Params: { id: string } }>(
    '/api/connections/:id/shovels',
    async (req): Promise<ShovelListResponse> => {
      const c = registry.client(req.params.id);
      const notes: string[] = [];
      const [defs, statuses] = await Promise.all([
        c.parameters<ShovelValue>('shovel').catch((e: unknown) => {
          if (!isUnavailable(e)) throw e;
          notes.push(
            'Definitions are hidden – reading runtime parameters requires the "policymaker" tag.',
          );
          return undefined;
        }),
        c.shovels().catch((e: unknown) => {
          if (!isUnavailable(e)) throw e;
          notes.push(
            isManagementApiError(e) && e.kind === 'not_found'
              ? 'Shovel status is unavailable – the rabbitmq_shovel_management plugin is not enabled.'
              : 'Shovel status is hidden – it requires the "monitoring" tag.',
          );
          return undefined as ShovelStatus[] | undefined;
        }),
      ]);
      return {
        rows: mergeShovels(defs, statuses),
        definitionsAvailable: defs !== undefined,
        statusAvailable: statuses !== undefined,
        notes,
      };
    },
  );

  app.put<{ Params: Params }>('/api/connections/:id/shovels/:vhost/:name', async (req) => {
    assertWritable(req.params.id);
    const { vhost, name } = req.params;
    const body = parse(saveSchema, req.body) as ShovelSaveRequest;
    const issues = validateShovel(shovelFormFromValue(name, vhost, body.value));
    if (hasErrors(issues)) throw new ValidationError(issues.filter((i) => i.severity === 'error'));

    const c = registry.client(req.params.id);
    const previous = await c
      .parameter<ShovelValue>('shovel', vhost, name)
      .then((p) => p.value)
      .catch((e: unknown) => {
        if (isManagementApiError(e) && e.kind === 'not_found') return undefined;
        throw e;
      });
    const { value, unresolved } = restoreMaskedPasswords(
      body.value,
      previous,
      registry.knownCredentials(),
    );
    if (unresolved.length) {
      throw new ValidationError(
        unresolved.map((u) => ({
          path: 'uri',
          message: `Password for ${u} is unknown – enter it in the URI`,
        })),
      );
    }
    await guard.write(req.params.id, 'shovel.save', { vhost, name }, () =>
      c.setParameter('shovel', vhost, name, value),
    );
    return { ok: true, created: previous === undefined };
  });

  app.delete<{ Params: Params }>(
    '/api/connections/:id/shovels/:vhost/:name',
    async (req, reply) => {
      assertWritable(req.params.id);
      const { vhost, name } = req.params;
      await guard.write(req.params.id, 'shovel.delete', { vhost, name }, () =>
        registry.client(req.params.id).deleteParameter('shovel', vhost, name),
      );
      reply.code(204);
    },
  );

  app.post<{ Params: Params }>(
    '/api/connections/:id/shovels/:vhost/:name/restart',
    async (req, reply) => {
      assertWritable(req.params.id);
      const { vhost, name } = req.params;
      await guard.write(req.params.id, 'shovel.restart', { vhost, name }, () =>
        registry.client(req.params.id).restartShovel(vhost, name),
      );
      reply.code(204);
    },
  );

  /** Pre-flight check of an unsaved definition. Never writes anything. */
  app.post<{ Params: { id: string } }>('/api/connections/:id/shovels/check', async (req) => {
    const body = parse(checkSchema, req.body) as ShovelCheckRequest;
    const c = registry.client(req.params.id);
    const previous = body.name
      ? await c
          .parameter<ShovelValue>('shovel', body.vhost, body.name)
          .then((p) => p.value)
          .catch(() => undefined)
      : undefined;
    const { value, unresolved } = restoreMaskedPasswords(
      body.value,
      previous,
      registry.knownCredentials(),
    );
    return checkShovel(c, body.vhost, value, unresolved);
  });
}
