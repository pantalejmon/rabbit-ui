import { connect, type Channel, type ChannelModel, type RecoveringChannelModel } from 'amqplib';
import type { FastifyBaseLogger } from 'fastify';

/** Routing-key prefixes of `amq.rabbitmq.event` that change the topology graph. */
const TOPOLOGY_KEYS = ['queue.#', 'exchange.#', 'binding.#', 'policy.#', 'parameter.#', 'vhost.#'];
const EVENT_EXCHANGE = 'amq.rabbitmq.event';

export interface BrokerEvent {
  /** e.g. `queue.created`, `binding.deleted`, `policy.set` */
  type: string;
  vhost: string | undefined;
}

export type EventWatcherState =
  { status: 'connecting' } | { status: 'active' } | { status: 'failed'; reason: string };

/**
 * Listens to `rabbitmq_event_exchange` over AMQP and reports topology changes.
 * Uses amqplib's recovery so a broker restart does not end the subscription;
 * every reconnect is reported as a `resync` because events may have been missed.
 */
export class EventWatcher {
  private model: RecoveringChannelModel | undefined;
  private closed = false;
  state: EventWatcherState = { status: 'connecting' };

  constructor(
    private readonly url: string,
    private readonly handlers: {
      onEvent: (e: BrokerEvent) => void;
      onResync: () => void;
      onState: (s: EventWatcherState) => void;
    },
    private readonly log: FastifyBaseLogger,
  ) {}

  async start(): Promise<void> {
    try {
      this.model = await connect(this.url, {
        clientProperties: { connection_name: 'rabbit-ui topology events' },
        timeout: 8_000,
        recovery: {
          initialDelay: 500,
          maxDelay: 30_000,
          // Fail fast on misconfiguration; keep retrying once it worked.
          initialMaxRetries: 1,
          setup: async (model: ChannelModel) => {
            const ch = await model.createChannel();
            ch.on('error', (err: Error) => this.fail(err));
            await this.subscribe(ch);
          },
        },
      });
    } catch (e) {
      this.fail(e as Error);
      return;
    }
    this.model.on('error', (err: Error) =>
      this.log.debug({ err }, 'event watcher connection error'),
    );
    this.model.on('disconnect', () => this.setState({ status: 'connecting' }));
    this.model.on('connect', () => {
      // `connect` also fires for the first connection; resync is harmless then.
      this.setState({ status: 'active' });
      this.handlers.onResync();
    });
    this.model.on('reconnect-failed', (err: Error) => this.fail(err));
    this.setState({ status: 'active' });
  }

  private async subscribe(ch: Channel) {
    // Server-named, exclusive, auto-deleted: disappears with the connection.
    const { queue } = await ch.assertQueue('', {
      exclusive: true,
      autoDelete: true,
      durable: false,
    });
    for (const key of TOPOLOGY_KEYS) await ch.bindQueue(queue, EVENT_EXCHANGE, key);
    await ch.consume(
      queue,
      (msg) => {
        if (!msg) return;
        const headers = msg.properties.headers ?? {};
        const vhost = headers.vhost;
        this.handlers.onEvent({
          type: msg.fields.routingKey,
          vhost:
            typeof vhost === 'string'
              ? vhost
              : Buffer.isBuffer(vhost)
                ? vhost.toString()
                : undefined,
        });
      },
      { noAck: true },
    );
  }

  private fail(err: Error) {
    if (this.closed || this.state.status === 'failed') return;
    const reason = /NOT_FOUND/.test(err.message)
      ? `Exchange ${EVENT_EXCHANGE} not found in the AMQP URL's vhost (rabbitmq_event_exchange disabled or configured for another vhost)`
      : /ACCESS_REFUSED|403/.test(err.message)
        ? 'Access refused – the user needs read permission on amq.rabbitmq.event and configure/write on server-named queues'
        : err.message;
    this.log.info({ reason }, 'topology events unavailable – falling back to polling');
    this.setState({ status: 'failed', reason });
    const m = this.model;
    this.model = undefined;
    void m?.close().catch(() => undefined);
  }

  private setState(s: EventWatcherState) {
    this.state = s;
    this.handlers.onState(s);
  }

  async close(): Promise<void> {
    this.closed = true;
    const m = this.model;
    this.model = undefined;
    await m?.close().catch(() => undefined);
  }
}

/** Puts the connection's credentials into the AMQP URL when it has none. */
export function amqpUrlWithCredentials(
  amqpUrl: string,
  username?: string,
  password?: string,
): string {
  const u = new URL(amqpUrl);
  if (!u.username && username) {
    // The URL setters percent-encode reserved characters themselves.
    u.username = username;
    u.password = password ?? '';
  }
  return u.toString();
}
