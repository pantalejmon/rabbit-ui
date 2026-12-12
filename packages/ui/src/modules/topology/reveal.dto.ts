import type { Dispatch, SetStateAction } from 'react';

/** Bringing a node into view, from `useReveal`. */
export interface Reveal {
  revealNode: (id: string) => void;
  /** Reveals the node once the next layout has drawn it. */
  revealWhenDrawn: Dispatch<SetStateAction<string | null>>;
}
