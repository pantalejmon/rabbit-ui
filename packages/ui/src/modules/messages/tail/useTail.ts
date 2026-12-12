import { useCallback, useEffect, useRef, useState } from 'react';
import type { TailedMessage, TailEvent } from '@rabbit-ui/core/messages/tail.dto';
import { messagesApi } from '../messages.api';

/** Messages kept in the browser; older ones are dropped from the bottom. */
export const TAIL_BUFFER = 500;

export interface ShownMessage extends TailedMessage {
  /** Arrival number in this tail – a stable list key. */
  seq: number;
}

export type TailState =
  | { status: 'idle' }
  | { status: 'starting' }
  | { status: 'live'; queue: string; maxRatePerSecond: number; queueLimit: number }
  | { status: 'ended'; reason: string };

export interface TailTarget {
  vhost: string;
  exchange: string;
  pattern: string;
}

/** Newest first; `items` arrive oldest first. */
const prepend = (list: ShownMessage[], items: readonly ShownMessage[]) =>
  [...[...items].reverse(), ...list].slice(0, TAIL_BUFFER);

/**
 * A live tail over server-sent events. Closing the EventSource ends the tail on the
 * server, which deletes its queue – so leaving the page cleans up by itself.
 */
export function useTail(connId: string) {
  const source = useRef<EventSource | undefined>(undefined);
  const seq = useRef(0);
  const pausedRef = useRef(false);
  /** Arrived while paused, oldest first; shown on resume. */
  const heldRef = useRef<ShownMessage[]>([]);
  const [state, setState] = useState<TailState>({ status: 'idle' });
  const [messages, setMessages] = useState<ShownMessage[]>([]);
  const [held, setHeld] = useState(0);
  const [paused, setPausedState] = useState(false);

  const close = useCallback(() => {
    source.current?.close();
    source.current = undefined;
  }, []);
  useEffect(() => close, [close]);

  const start = (target: TailTarget) => {
    close();
    setState({ status: 'starting' });
    const es = new EventSource(messagesApi.tailUrl(connId, target));
    source.current = es;
    const on = <TType extends TailEvent['type']>(
      type: TType,
      handle: (event: Extract<TailEvent, { type: TType }>) => void,
    ) =>
      es.addEventListener(type, (event) =>
        handle(
          JSON.parse((event as MessageEvent<string>).data) as Extract<TailEvent, { type: TType }>,
        ),
      );
    on('started', (event) => setState({ status: 'live', ...event }));
    on('message', (event) => {
      const shown = { ...event.message, seq: ++seq.current };
      if (pausedRef.current) {
        heldRef.current = [...heldRef.current, shown].slice(-TAIL_BUFFER);
        setHeld(heldRef.current.length);
      } else {
        setMessages((list) => prepend(list, [shown]));
      }
    });
    on('ended', (event) => {
      close();
      setState({ status: 'ended', reason: event.reason });
    });
    es.onerror = () => {
      // EventSource would reconnect and silently start a new tail; we stop instead
      close();
      setState((tailState) =>
        tailState.status === 'ended'
          ? tailState
          : {
              status: 'ended',
              reason:
                tailState.status === 'starting'
                  ? 'The tail could not start. The connection may be read-only or unreachable.'
                  : 'Lost the connection to the rabbit-ui server.',
            },
      );
    };
  };

  const stop = () => {
    close();
    setState({ status: 'ended', reason: 'Stopped. The tail queue was deleted.' });
  };

  const setPaused = (next: boolean) => {
    pausedRef.current = next;
    setPausedState(next);
    if (!next) {
      const items = heldRef.current;
      heldRef.current = [];
      setHeld(0);
      setMessages((list) => prepend(list, items));
    }
  };

  const clear = () => {
    heldRef.current = [];
    setHeld(0);
    setMessages([]);
  };

  return { state, messages, held, paused, start, stop, setPaused, clear };
}
