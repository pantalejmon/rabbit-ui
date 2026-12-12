import { connect, type ChannelModel } from 'amqplib';
import {
  effectiveVhost,
  isLocalUri,
  parseAmqpUri,
  redactAmqpUri,
} from '@rabbit-ui/core/shovels/amqp-uri';
import { isManagementApiError } from '@rabbit-ui/core/management/errors';
import {
  shovelFormFromValue,
  type ShovelEndpointForm,
  type ShovelValue,
} from '@rabbit-ui/core/shovels/form';
import type { ManagementClient } from '@rabbit-ui/core/management/client';
import type { ShovelCheckResult, ShovelCheckStep } from '@rabbit-ui/core/shovels/contract';

const CONNECT_TIMEOUT_MS = 6_000;

type Endpoint = 'source' | 'destination';

/**
 * Pre-flight checks for a shovel definition.
 *
 * - Direct (local) URIs are checked through the management API of the
 *   connection the shovel will be created on.
 * - Remote URIs are tested by opening a real AMQP connection from the
 *   rabbit-ui server and passively declaring the queue / exchange.
 *
 * Remote checks run from rabbit-ui's network, not from the broker node – DNS,
 * firewalls and TLS trust can differ; the result says so.
 */
export async function checkShovel(
  client: ManagementClient,
  vhost: string,
  value: ShovelValue,
  /** URIs whose `***` password could not be restored – connecting would only test the mask. */
  unresolved: readonly string[] = [],
): Promise<ShovelCheckResult> {
  const form = shovelFormFromValue('check', vhost, value);
  const steps: ShovelCheckStep[] = [];
  const run = (endpoint: Endpoint, endpointForm: ShovelEndpointForm) => {
    const first = endpointForm.uris.find((uri) => uri.trim()) ?? '';
    if (unresolved.includes(first)) {
      steps.push({
        endpoint,
        uri: first,
        check: 'connect',
        status: 'skip',
        message: 'Password unknown – the URI still contains ***',
        hint: 'Type the password: it is only kept for URIs with the same host, port and user as the saved definition or a saved connection.',
      });
      return Promise.resolve();
    }
    return checkEndpoint(client, endpoint, endpointForm).then(
      (endpointSteps) => void steps.push(...endpointSteps),
    );
  };
  await Promise.all([run('source', form.src), run('destination', form.dest)]);
  steps.sort((leftStep, rightStep) =>
    leftStep.endpoint === rightStep.endpoint ? 0 : leftStep.endpoint === 'source' ? -1 : 1,
  );
  return {
    steps,
    note: 'Remote endpoints were tested from the rabbit-ui server. The shovel connects from the broker node – DNS, firewalls and TLS certificates may differ there.',
  };
}

async function checkEndpoint(
  client: ManagementClient,
  endpoint: Endpoint,
  endpointForm: ShovelEndpointForm,
): Promise<ShovelCheckStep[]> {
  const raw = endpointForm.uris.find((uri) => uri.trim()) ?? '';
  const uri = redactAmqpUri(raw);
  const step = (step: Omit<ShovelCheckStep, 'endpoint' | 'uri'>): ShovelCheckStep => ({
    endpoint,
    uri,
    ...step,
  });

  let parts;
  try {
    parts = parseAmqpUri(raw);
  } catch (err) {
    return [step({ check: 'uri', status: 'fail', message: (err as Error).message })];
  }
  if (endpointForm.protocol === 'amqp10') {
    return [
      step({ check: 'connect', status: 'skip', message: 'AMQP 1.0 endpoints are not checked yet' }),
    ];
  }
  const objectCheck =
    endpointForm.target === 'queue' || endpointForm.target === 'exchange'
      ? endpointForm.target
      : undefined;
  const steps: ShovelCheckStep[] = [];
  const missing = (what: string) =>
    endpointForm.predeclared
      ? step({
          check: objectCheck!,
          status: 'fail',
          message: `${what} does not exist`,
          hint: '"predeclared" is set, so the shovel will not create it.',
        })
      : step({
          check: objectCheck!,
          status: 'warn',
          message: `${what} does not exist – the shovel will declare it`,
          hint: 'Requires "configure" permission. Declared with default arguments (e.g. a classic queue).',
        });

  // ------------------------------------------------ local: via management API
  if (isLocalUri(parts)) {
    const vh = effectiveVhost(parts);
    try {
      await client.vhost(vh);
      steps.push(
        step({
          check: 'vhost',
          status: 'ok',
          message: `Vhost "${vh}" exists on this broker (direct connection)`,
        }),
      );
    } catch (err) {
      if (isManagementApiError(err) && err.kind === 'not_found') {
        steps.push(
          step({
            check: 'vhost',
            status: 'fail',
            message: `Vhost "${vh}" does not exist on this broker`,
            hint:
              parts.vhost === ''
                ? 'The URI ends with "/" – that is an empty vhost name.'
                : undefined,
          }),
        );
        return steps;
      }
      steps.push(
        step({
          check: 'vhost',
          status: 'skip',
          message: `Cannot verify vhost "${vh}": ${(err as Error).message}`,
        }),
      );
    }
    if (objectCheck && endpointForm.name) {
      const label = `${objectCheck === 'queue' ? 'Queue' : 'Exchange'} "${endpointForm.name}"`;
      try {
        await (objectCheck === 'queue'
          ? client.queue(vh, endpointForm.name)
          : client.exchange(vh, endpointForm.name));
        steps.push(step({ check: objectCheck, status: 'ok', message: `${label} exists` }));
      } catch (err) {
        if (isManagementApiError(err) && err.kind === 'not_found') {
          steps.push(missing(label));
        } else {
          steps.push(
            step({
              check: objectCheck,
              status: 'skip',
              message: `Cannot verify ${label}: ${(err as Error).message}`,
            }),
          );
        }
      }
    }
    return steps.map((step) => (step.hint === undefined ? omitHint(step) : step));
  }

  // ------------------------------------------------------- remote: over AMQP
  let model: ChannelModel | undefined;
  const tls = parts.scheme === 'amqps';
  const target = `${parts.host}:${parts.port ?? (tls ? 5671 : 5672)}`;
  try {
    try {
      model = await connect(raw, {
        timeout: CONNECT_TIMEOUT_MS,
        clientProperties: { connection_name: 'rabbit-ui shovel check' },
      });
      steps.push(
        step({
          check: 'connect',
          status: 'ok',
          message: `Connected to ${target} as ${parts.username ?? 'guest'}, vhost "${effectiveVhost(parts)}"`,
        }),
      );
    } catch (err) {
      const classified = classifyConnectError(err as Error, target, parts.vhost);
      if (tls && classified.tlsTrust) {
        // The broker node uses its own cacertfile – rabbit-ui may not trust that CA. Retry unverified to continue.
        model = await connect(raw, {
          timeout: CONNECT_TIMEOUT_MS,
          rejectUnauthorized: false,
        }).catch(() => undefined);
        steps.push(
          step({
            check: 'tls',
            status: 'warn',
            message: `TLS certificate of ${target} is not trusted by the rabbit-ui server (${(err as Error).message})`,
            hint: 'The broker node validates against the cacertfile in the URI, which rabbit-ui cannot read. Remaining checks ran without verification.',
          }),
        );
        if (!model) {
          return steps;
        }
      } else {
        steps.push(
          step({
            check: 'connect',
            status: 'fail',
            message: classified.message,
            hint: classified.hint,
          }),
        );
        return steps;
      }
    }
    model.on('error', () => undefined);

    if (objectCheck && endpointForm.name) {
      const label = `${objectCheck === 'queue' ? 'Queue' : 'Exchange'} "${endpointForm.name}"`;
      const ch = await model.createChannel();
      ch.on('error', () => undefined);
      try {
        await (objectCheck === 'queue'
          ? ch.checkQueue(endpointForm.name)
          : ch.checkExchange(endpointForm.name));
        steps.push(step({ check: objectCheck, status: 'ok', message: `${label} exists` }));
        await ch.close().catch(() => undefined);
      } catch (err) {
        const msg = (err as Error).message;
        if (/NOT_FOUND|404/.test(msg)) {
          steps.push(missing(label));
        } else if (/ACCESS_REFUSED|403/.test(msg)) {
          steps.push(
            step({
              check: objectCheck,
              status: 'fail',
              message: `No permission to access ${label}`,
              hint: "Check the user's vhost permissions (configure / write / read).",
            }),
          );
        } else {
          steps.push(
            step({
              check: objectCheck,
              status: 'warn',
              message: `Could not check ${label}: ${msg}`,
            }),
          );
        }
      }
    }
    return steps;
  } finally {
    await model?.close().catch(() => undefined);
  }
}

function omitHint(checkStep: ShovelCheckStep): ShovelCheckStep {
  const { hint: _h, ...rest } = checkStep;
  return rest;
}

/** Turns amqplib / socket errors into a message and a hint. */
export function classifyConnectError(
  err: Error & { code?: string },
  target: string,
  vhost: string | undefined,
): { message: string; hint?: string; tlsTrust?: boolean } {
  const message = err.message ?? '';
  const code = err.code ?? '';
  if (/ACCESS_REFUSED|403|Login was refused|PLAIN login refused/i.test(message)) {
    return {
      message: `Authentication failed at ${target}`,
      hint: 'Wrong user name or password in the URI.',
    };
  }
  // amqplib reports a refused vhost (530 NOT_ALLOWED) only as an unexpected close during open.
  if (
    /NOT_ALLOWED|530|vhost .* not found|access to vhost|Expected ConnectionOpenOk; got <ConnectionClose/i.test(
      message,
    )
  ) {
    return {
      message: `Vhost "${vhost ?? '/'}" does not exist on ${target} or the user has no access`,
      hint:
        vhost === ''
          ? 'The URI ends with "/" – that is an empty vhost name. Use %2F for the default vhost.'
          : 'The default vhost is written as %2F.',
    };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || /getaddrinfo/i.test(message)) {
    return {
      message: `Host of ${target} cannot be resolved from the rabbit-ui server`,
      hint: 'If the broker node can resolve it (e.g. a cluster-internal name), the shovel may still work.',
    };
  }
  if (code === 'ECONNREFUSED') {
    return {
      message: `Connection refused by ${target}`,
      hint: 'Nothing listens on that port. AMQP is 5672, AMQPS 5671.',
    };
  }
  if (code === 'ETIMEDOUT' || /timeout/i.test(message)) {
    return {
      message: `Timed out connecting to ${target}`,
      hint: 'Firewall or network policy – or the host is not reachable from rabbit-ui.',
    };
  }
  if (/self[- ]signed|unable to verify|certificate|CERT_/i.test(message) || /CERT/.test(code)) {
    return { message: `TLS certificate not trusted: ${message}`, tlsTrust: true };
  }
  if (/wrong version number|EPROTO|handshake|ssl/i.test(message)) {
    return {
      message: `TLS handshake failed with ${target}`,
      hint: 'amqps:// on a plain AMQP port (or the reverse)?',
    };
  }
  if (/socket closed|ECONNRESET|Unexpected close/i.test(message)) {
    return {
      message: `Connection to ${target} was closed during the handshake`,
      hint: 'Often a TLS/plain mismatch or a proxy that rejects AMQP.',
    };
  }
  return { message: `Cannot connect to ${target}: ${message || code}` };
}
