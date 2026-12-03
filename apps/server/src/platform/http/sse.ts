import type { FastifyReply, FastifyRequest } from 'fastify';

const SSE_HEARTBEAT_MS = 15_000;
/** How long the browser's EventSource waits before reconnecting. */
const SSE_RETRY_MS = 3_000;

export interface EventStream {
  send(type: string, data: unknown): void;
  /** True once the client left or `end` was called. */
  isClosed(): boolean;
  /** Runs `fn` once the stream closes (at once if it already has). */
  onClose(fn: () => void): void;
  /** Ends the response; the client sees the stream close. */
  end(): void;
}

/**
 * Switches a request to server-sent events. Call it only after everything that can fail
 * with an ordinary error response has run.
 */
export function openEventStream(req: FastifyRequest, reply: FastifyReply): EventStream {
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no', // nginx / ingress: do not buffer
  });
  res.write(`retry: ${SSE_RETRY_MS}\n\n`);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), SSE_HEARTBEAT_MS);
  let closed = false;
  const closeHandlers: Array<() => void> = [];
  const close = () => {
    if (!closed) {
      closed = true;
      clearInterval(heartbeat);
      closeHandlers.forEach((fn) => fn());
    }
  };
  req.raw.on('close', close);
  return {
    send: (type, data) => {
      if (!closed) {
        res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    },
    isClosed: () => closed,
    onClose: (fn) => (closed ? fn() : void closeHandlers.push(fn)),
    end: () => {
      close();
      res.end();
    },
  };
}
