import type { PeekSideEffect } from '@rabbit-ui/core/messages/peek.dto';
import type { JSX } from 'react';

/** What fetching will do to the queue, said before the user clicks. */
export function SideEffects({
  effects,
}: {
  effects: readonly PeekSideEffect[];
}): JSX.Element | null {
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
