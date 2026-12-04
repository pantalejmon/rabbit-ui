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

/** At most this many results are listed – typing narrows the rest. */
export const MAX_RESULTS = 50;

/** Worse than any label match: a name the user typed beats a type or vhost that happens to match. */
const DETAIL_PENALTY = 5;

/** Better matches score lower (0 exact … 4 letters with gaps); undefined means no match. */
function score(text: string, query: string): number | undefined {
  const t = text.toLowerCase();
  if (t === query) {
    return 0;
  }
  if (t.startsWith(query)) {
    return 1;
  }
  const at = t.indexOf(query);
  if (at >= 0) {
    // a match at a word start ("created" in "orders.created") beats one inside a word
    return /[\s./:_-]/.test(t[at - 1] ?? '') ? 2 : 3;
  }
  // the letters in order, with gaps: "ordcr" finds "orders.created"
  let from = 0;
  for (const ch of query) {
    from = t.indexOf(ch, from) + 1;
    if (from === 0) {
      return undefined;
    }
  }
  return 4;
}

/**
 * The commands matching `query`, best first; within the same quality the given order is kept, so
 * groups stay together. Every word of the query must match the label or the detail.
 */
export function rankCommands(
  commands: readonly Command[],
  query: string,
  limit = MAX_RESULTS,
): Command[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return commands.slice(0, limit);
  }
  const ranked: Array<{ command: Command; score: number; index: number }> = [];
  commands.forEach((command, index) => {
    let total = 0;
    for (const word of words) {
      const best = Math.min(
        score(command.label, word) ?? Infinity,
        (score(command.detail ?? '', word) ?? Infinity) + DETAIL_PENALTY,
      );
      if (best === Infinity) {
        return;
      }
      total += best;
    }
    ranked.push({ command, score: total, index });
  });
  return ranked
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, limit)
    .map((r) => r.command);
}
