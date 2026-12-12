import type { PeekSideEffect } from '@rabbit-ui/core/messages/peek.dto';

/** What fetching will do to the queue, said before the user clicks. */
export function SideEffects({ effects }: { effects: readonly PeekSideEffect[] }) {
  if (effects.length === 0) {
    return null;
  }
  return (
    <ul className="side-effects" aria-label="Side effects">
      {effects.map((effect) => (
        <li
          key={effect.message}
          className={`side-effects__item side-effects__item--${effect.severity}`}
        >
          {effect.message}
        </li>
      ))}
    </ul>
  );
}
