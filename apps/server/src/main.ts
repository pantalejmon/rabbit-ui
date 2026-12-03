#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { buildApp } from './app.js';
import { loadConfig } from './platform/config/config.js';
import { ConfigError } from './platform/config/config-error.js';
import { VERSION } from './platform/version.js';

const HELP = `rabbit-ui ${VERSION} – a readable UI for RabbitMQ

Usage: rabbit-ui [options]

Options:
  -c, --config <file>  YAML config file (env: RABBIT_UI_CONFIG)
  -H, --host <host>    Bind address (default 127.0.0.1, env: RABBIT_UI_HOST)
  -p, --port <port>    Port (default 15680, env: RABBIT_UI_PORT)
  -v, --version        Print version
  -h, --help           Show this help

Quick start without a config file:
  RABBIT_UI_MANAGEMENT_URL=http://localhost:15672 \\
  RABBIT_UI_USERNAME=guest RABBIT_UI_PASSWORD=guest rabbit-ui
`;

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: 'string', short: 'c' },
      host: { type: 'string', short: 'H' },
      port: { type: 'string', short: 'p' },
      version: { type: 'boolean', short: 'v' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    return void process.stdout.write(HELP);
  }
  if (values.version) {
    return void process.stdout.write(`${VERSION}\n`);
  }

  const config = loadConfig({
    configPath: values.config,
    overrides: { host: values.host, port: values.port ? Number(values.port) : undefined },
  });

  if (config.server.host !== '127.0.0.1' && config.server.host !== 'localhost') {
    // Authentication arrives in M5 – until then exposing the server is the operator's call.
    console.warn(
      `WARNING: listening on ${config.server.host} without authentication. ` +
        'Anyone who can reach this port can use the configured broker credentials.',
    );
  }

  const app = await buildApp({ config });
  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'shutting down');
    await app.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: config.server.host, port: config.server.port });
}

main().catch((e: unknown) => {
  if (e instanceof ConfigError) {
    console.error(e.message);
    process.exit(2);
  }
  console.error(e);
  process.exit(1);
});
