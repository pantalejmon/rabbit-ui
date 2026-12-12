import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem.dto';
import type { FastifyInstance } from 'fastify';

/** Serves the built UI with an SPA fallback. Returns false when no build was found. */
export async function serveUi(
  app: FastifyInstance,
  configuredDir: string | undefined,
): Promise<boolean> {
  const dir = resolveUiDir(configuredDir);
  if (!dir) {
    return false;
  }
  // .br / .gz written by the UI build (packages/ui/scripts/compress.mjs), sent when accepted
  await app.register(fastifyStatic, { root: dir, wildcard: false, preCompressed: true });
  app.setNotFoundHandler((req, reply) => {
    if (req.method === 'GET' && !req.url.startsWith('/api/')) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'not_found', message: 'Not found' } satisfies ApiProblem);
  });
  return true;
}

function resolveUiDir(configured: string | undefined): string | undefined {
  const candidates = configured
    ? [configured]
    : [
        // Bundled next to the server (Docker image, npm package)
        fileURLToPath(new URL('../../public', import.meta.url)),
        // Monorepo checkout
        fileURLToPath(new URL('../../../../packages/ui/dist', import.meta.url)),
      ];
  return candidates.find((dir) => existsSync(`${dir}/index.html`));
}
