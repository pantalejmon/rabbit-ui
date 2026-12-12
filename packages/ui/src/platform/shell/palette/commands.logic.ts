import type { Command } from './commands.dto';

/** At most this many results are listed – typing narrows the rest. */
export const MAX_RESULTS = 50;

/** Worse than any label match: a name the user typed beats a type or vhost that happens to match. */
const DETAIL_PENALTY = 5;

/** Better matches score lower (0 exact … 4 letters with gaps); undefined means no match. */
function score(text: string, query: string): number | undefined {
  const needle = text.toLowerCase();
  if (needle === query) {
    return 0;
  }
  if (needle.startsWith(query)) {
    return 1;
  }
  const at = needle.indexOf(query);
  if (at >= 0) {
    // a match at a word start ("created" in "orders.created") beats one inside a word
    return /[\s./:_-]/.test(needle[at - 1] ?? '') ? 2 : 3;
  }
  // the letters in order, with gaps: "ordcr" finds "orders.created"
  let from = 0;
  for (const ch of query) {
    from = needle.indexOf(ch, from) + 1;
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
    .sort(
      (leftItem, rightItem) => leftItem.score - rightItem.score || leftItem.index - rightItem.index,
    )
    .slice(0, limit)
    .map((ranked) => ranked.command);
}
