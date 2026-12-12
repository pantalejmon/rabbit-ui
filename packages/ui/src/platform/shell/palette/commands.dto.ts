import type { LucideIcon } from 'lucide-react';

/** One entry of the command palette: a place to go or something to do. */
export interface Command {
  /** Unique across all groups. */
  id: string;
  /** Heading the command is listed under, e.g. "Queues". */
  group: string;
  label: string;
  /** Secondary text, also searched – a vhost, a type, a state. */
  detail?: string;
  icon?: LucideIcon;
  /** Where the command goes … */
  href?: string;
  /** … or what it does. */
  perform?: () => void;
}

/** Where the palette is opened: the connection and vhost commands refer to. */
export interface PaletteContext {
  connId: string;
  vhost: string | undefined;
}

/**
 * Commands a module contributes (its queues, shovels, …), loaded while the palette is open.
 * A query, not a hook, so the palette can load any number of them with `useQueries`.
 */
export interface CommandSource {
  key: (ctx: PaletteContext) => readonly unknown[];
  load: (ctx: PaletteContext) => Promise<Command[]>;
  /** False when the source has nothing for this context, e.g. needs a vhost. */
  enabled?: (ctx: PaletteContext) => boolean;
}
