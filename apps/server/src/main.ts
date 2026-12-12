#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { buildApp } from './app.js';
import { hashPassword } from './platform/auth/password-hash.util.js';
import { ConfigError } from './platform/config/config.error.js';
import { loadConfig } from './platform/config/config.logic.js';
import { isLoopback } from './platform/config/loopback.util.js';
import { VERSION } from './platform/version.constants.js';

const HELP = `rabbit-ui ${VERSION} – a readable UI for RabbitMQ

Usage: rabbit-ui [options]
       rabbit-ui hash-password   Read a password from stdin, print its hash for auth.users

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

/** Reads one line from stdin; on a terminal without echoing it. */
async function readPassword(): Promise<string> {
  const stdin = process.stdin;
  if (stdin.isTTY) {
    process.stderr.write('Password: ');
    stdin.setRawMode(true);
  }
  let input = '';
  stdin.setEncoding('utf8');
  for await (const chunk of stdin) {
    input += String(chunk);
    // Ctrl-C in raw mode arrives as a character instead of a signal
    if (input.includes('\u0003')) {
      process.exit(130);
    }
    if (/[\r\n]/.test(input)) {
      break;
    }
  }
  if (stdin.isTTY) {
    stdin.setRawMode(false);
    process.stderr.write('\n');
  }
  stdin.pause();
  return input.split(/\r?\n|\r/)[0] ?? '';
}

async function printPasswordHash() {
  const password = await readPassword();
  if (password === '') {
    console.error('No password given.');
    process.exit(2);
  }
  process.stdout.write(`${await hashPassword(password)}\n`);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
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
  if (positionals[0] === 'hash-password') {
    return printPasswordHash();
  }
  if (positionals.length > 0) {
    console.error(`Unknown command "${positionals[0]}".\n\n${HELP}`);
    process.exit(2);
  }

  const config = loadConfig({
    configPath: values.config,
    overrides: { host: values.host, port: values.port ? Number(values.port) : undefined },
  });

  if (config.auth.mode === 'none' && !isLoopback(config.server.host)) {
    // allowed only by auth.allowRemote – the operator said a proxy in front authenticates
    console.warn(
      `WARNING: listening on ${config.server.host} without authentication (auth.allowRemote). ` +
        'Make sure only an authenticating proxy can reach this port.',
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

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    console.error(error.message);
    process.exit(2);
  }
  console.error(error);
  process.exit(1);
});
