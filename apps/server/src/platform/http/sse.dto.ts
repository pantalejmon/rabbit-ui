export interface EventStream {
  send(type: string, data: unknown): void;
  /** True once the client left or `end` was called. */
  isClosed(): boolean;
  /** Runs `fn` once the stream closes (at once if it already has). */
  onClose(fn: () => void): void;
  /** Ends the response; the client sees the stream close. */
  end(): void;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Streams open right now – ended when the server closes. */
    eventStreams: Set<EventStream>;
  }
}
