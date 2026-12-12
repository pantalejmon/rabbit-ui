import type { FlowAnimation } from './flow.dto';
import type { JSX } from 'react';

/** Share of the period after which a key time counts as the end. */
const WHOLE_PERIOD = 0.999;

/**
 * Dots moving along `path` (flow.ts says how many and how fast). Each dot starts `gapS` after the
 * previous one – negative begin times, so the stream is already under way when it appears – and
 * stays hidden between arriving and its next start.
 */
export function FlowDots({
  path,
  animation,
}: {
  path: string;
  animation: FlowAnimation;
}): JSX.Element {
  const { travelS, gapS, dots, periodS } = animation;
  const moving = travelS / periodS;
  const continuous = moving >= WHOLE_PERIOD;
  return (
    <g className="tedge-dots" aria-hidden>
      {Array.from({ length: dots }, (_, index) => {
        const begin = `${(-index * gapS).toFixed(3)}s`;
        return (
          <circle key={index} r={2.5}>
            <animateMotion
              path={path}
              dur={`${periodS}s`}
              begin={begin}
              repeatCount="indefinite"
              calcMode="linear"
              keyPoints={continuous ? '0;1' : '0;1;1'}
              keyTimes={continuous ? '0;1' : `0;${moving.toFixed(4)};1`}
            />
            {!continuous && (
              <animate
                attributeName="opacity"
                values="1;0"
                keyTimes={`0;${moving.toFixed(4)}`}
                calcMode="discrete"
                dur={`${periodS}s`}
                begin={begin}
                repeatCount="indefinite"
              />
            )}
          </circle>
        );
      })}
    </g>
  );
}
