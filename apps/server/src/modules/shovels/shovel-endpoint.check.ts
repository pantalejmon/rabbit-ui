import { isManagementApiError } from '@rabbit-ui/core/management/errors.logic';
import type { ManagementClient } from '@rabbit-ui/core/management/management.client';
import {
  DEFAULT_PORTS,
  effectiveVhost,
  isLocalUri,
  parseAmqpUri,
  redactAmqpUri,
} from '@rabbit-ui/core/shovels/amqp-uri.logic';
import type { AmqpUriParts } from '@rabbit-ui/core/shovels/amqp-uri.dto';
import type { ShovelCheckStep } from '@rabbit-ui/core/shovels/contract.dto';
import type { ShovelEndpointForm } from '@rabbit-ui/core/shovels/form.dto';
import { AmqpSession } from '../../platform/amqp/amqp.session.js';
import { classifyConnectError } from './connect-error.logic.js';

const SESSION = { connectionName: 'rabbit-ui shovel check', timeoutMs: 6_000 };

type StepFields = Omit<ShovelCheckStep, 'endpoint' | 'uri'>;
type ObjectKind = 'queue' | 'exchange';

/**
 * Checks one end of a shovel (docs/shovels.md#connectivity-check). A direct (local) URI is
 * checked through the Management API of the connection the shovel is created on; a remote one by
 * opening a real AMQP connection from the rabbit-ui server and passively declaring the queue or
 * exchange.
 */
export class ShovelEndpointCheck {
  private readonly raw: string;
  private readonly uri: string;
  private readonly objectKind: ObjectKind | undefined;
  private readonly steps: ShovelCheckStep[] = [];

  constructor(
    private readonly client: ManagementClient,
    private readonly endpoint: ShovelCheckStep['endpoint'],
    private readonly form: ShovelEndpointForm,
  ) {
    this.raw = form.uris.find((uri) => uri.trim()) ?? '';
    this.uri = redactAmqpUri(this.raw);
    this.objectKind =
      form.target === 'queue' || form.target === 'exchange' ? form.target : undefined;
  }

  async run(): Promise<ShovelCheckStep[]> {
    let parts: AmqpUriParts;
    try {
      parts = parseAmqpUri(this.raw);
    } catch (error) {
      this.push({ check: 'uri', status: 'fail', message: (error as Error).message });
      return this.steps;
    }
    if (this.form.protocol === 'amqp10') {
      this.push({
        check: 'connect',
        status: 'skip',
        message: 'AMQP 1.0 endpoints are not checked yet',
      });
    } else if (isLocalUri(parts)) {
      await this.checkLocal(parts);
    } else {
      await this.checkRemote(parts);
    }
    return this.steps;
  }

  // ---------------------------------------------------------- local: Management API

  private async checkLocal(parts: AmqpUriParts): Promise<void> {
    const vhost = effectiveVhost(parts);
    try {
      await this.client.vhost(vhost);
      this.push({
        check: 'vhost',
        status: 'ok',
        message: `Vhost "${vhost}" exists on this broker (direct connection)`,
      });
    } catch (error) {
      if (isManagementApiError(error) && error.kind === 'not_found') {
        this.push({
          check: 'vhost',
          status: 'fail',
          message: `Vhost "${vhost}" does not exist on this broker`,
          hint:
            parts.vhost === '' ? 'The URI ends with "/" – that is an empty vhost name.' : undefined,
        });
        return;
      }
      this.push({
        check: 'vhost',
        status: 'skip',
        message: `Cannot verify vhost "${vhost}": ${(error as Error).message}`,
      });
    }
    const kind = this.objectKind;
    const name = this.form.name;
    if (!kind || !name) {
      return;
    }
    try {
      await (kind === 'queue' ? this.client.queue(vhost, name) : this.client.exchange(vhost, name));
      this.push({ check: kind, status: 'ok', message: `${this.label(kind, name)} exists` });
    } catch (error) {
      if (isManagementApiError(error) && error.kind === 'not_found') {
        this.pushMissing(kind, name);
      } else {
        this.push({
          check: kind,
          status: 'skip',
          message: `Cannot verify ${this.label(kind, name)}: ${(error as Error).message}`,
        });
      }
    }
  }

  // ------------------------------------------------------------- remote: over AMQP

  private async checkRemote(parts: AmqpUriParts): Promise<void> {
    const session = await this.connect(parts);
    if (!session) {
      return;
    }
    try {
      if (this.objectKind && this.form.name) {
        await this.checkObjectOverAmqp(session, this.objectKind, this.form.name);
      }
    } finally {
      await session.close();
    }
  }

  /** Connects as the shovel would; on a TLS trust failure it goes on unverified, with a warning. */
  private async connect(parts: AmqpUriParts): Promise<AmqpSession | undefined> {
    const tls = parts.scheme === 'amqps';
    const target = `${parts.host}:${parts.port ?? DEFAULT_PORTS[parts.scheme]}`;
    try {
      const session = await AmqpSession.open(this.raw, SESSION);
      this.push({
        check: 'connect',
        status: 'ok',
        message: `Connected to ${target} as ${parts.username ?? 'guest'}, vhost "${effectiveVhost(parts)}"`,
      });
      return session;
    } catch (error) {
      const classified = classifyConnectError(error as Error, target, parts.vhost);
      if (!tls || !classified.tlsTrust) {
        this.push({
          check: 'connect',
          status: 'fail',
          message: classified.message,
          hint: classified.hint,
        });
        return undefined;
      }
      // The broker node uses its own cacertfile – rabbit-ui may not trust that CA. Retry unverified to continue.
      const unverified = await AmqpSession.open(this.raw, {
        ...SESSION,
        tls: { rejectUnauthorized: false },
      }).catch(() => undefined);
      this.push({
        check: 'tls',
        status: 'warn',
        message: `TLS certificate of ${target} is not trusted by the rabbit-ui server (${(error as Error).message})`,
        hint: 'The broker node validates against the cacertfile in the URI, which rabbit-ui cannot read. Remaining checks ran without verification.',
      });
      return unverified;
    }
  }

  private async checkObjectOverAmqp(
    session: AmqpSession,
    kind: ObjectKind,
    name: string,
  ): Promise<void> {
    const label = this.label(kind, name);
    const channel = await session.channel();
    try {
      await (kind === 'queue' ? channel.checkQueue(name) : channel.checkExchange(name));
      this.push({ check: kind, status: 'ok', message: `${label} exists` });
    } catch (error) {
      const message = (error as Error).message;
      if (/NOT_FOUND|404/.test(message)) {
        this.pushMissing(kind, name);
      } else if (/ACCESS_REFUSED|403/.test(message)) {
        this.push({
          check: kind,
          status: 'fail',
          message: `No permission to access ${label}`,
          hint: "Check the user's vhost permissions (configure / write / read).",
        });
      } else {
        this.push({ check: kind, status: 'warn', message: `Could not check ${label}: ${message}` });
      }
    }
  }

  // ------------------------------------------------------------------------ steps

  private label(kind: ObjectKind, name: string): string {
    return `${kind === 'queue' ? 'Queue' : 'Exchange'} "${name}"`;
  }

  /** A missing queue or exchange fails only when the shovel will not declare it itself. */
  private pushMissing(kind: ObjectKind, name: string): void {
    const what = this.label(kind, name);
    this.push(
      this.form.predeclared
        ? {
            check: kind,
            status: 'fail',
            message: `${what} does not exist`,
            hint: '"predeclared" is set, so the shovel will not create it.',
          }
        : {
            check: kind,
            status: 'warn',
            message: `${what} does not exist – the shovel will declare it`,
            hint: 'Requires "configure" permission. Declared with default arguments (e.g. a classic queue).',
          },
    );
  }

  private push(fields: StepFields): void {
    const { hint, ...rest } = fields;
    this.steps.push({
      endpoint: this.endpoint,
      uri: this.uri,
      ...rest,
      ...(hint !== undefined && { hint }),
    });
  }
}
