import type { NodeStats, TopologyEdge } from '@rabbit-ui/core/topology/model.dto';

/**
 * Messages drawn as dots moving along the edges that carry them (docs/topology.md#message-flow).
 * Up to about 8 messages a second a dot arrives for each message, as often as they come; above,
 * the dots form a steady stream and one stands for several. Speed grows with the rate.
 */

/** Seconds a dot takes along an edge: 1 msg/s → 2.2 s, 10 → 1.5 s, 100 and more → 0.8 s. */
const TRAVEL_AT_ONE_PER_S = 2.2;
const TRAVEL_SHORTER_PER_DECADE_S = 0.7;
const MIN_TRAVEL_S = 0.8;
const MAX_TRAVEL_S = 3;
/** Dots never follow each other closer than this. */
const MIN_GAP_S = 0.12;
const MAX_DOTS_PER_EDGE = 16;
/** Rates are rounded to quarter decades, so small changes do not make the dots jump. */
const STEPS_PER_DECADE = 4;

export interface FlowAnimation {
  /** Seconds a dot takes from source to target. */
  travelS: number;
  /** Seconds between two dots – 1 / rate while dots stand for single messages. */
  gapS: number;
  dots: number;
  /** Each dot repeats after `dots × gapS`, invisible once it arrived. */
  periodS: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The rate an animation is drawn for: rounded on a logarithmic scale. */
export function roundedRate(rate: number): number {
  return 10 ** (Math.round(Math.log10(rate) * STEPS_PER_DECADE) / STEPS_PER_DECADE);
}

export function flowAnimation(rate: number): FlowAnimation | undefined {
  if (!(rate > 0) || !Number.isFinite(rate)) {
    return undefined;
  }
  const rounded = roundedRate(rate);
  const travelS = clamp(
    TRAVEL_AT_ONE_PER_S - TRAVEL_SHORTER_PER_DECADE_S * Math.log10(rounded),
    MIN_TRAVEL_S,
    MAX_TRAVEL_S,
  );
  const gapS = Math.max(1 / rounded, MIN_GAP_S, travelS / MAX_DOTS_PER_EDGE);
  const dots = Math.max(1, Math.ceil(travelS / gapS - 1e-9));
  return { travelS, gapS, dots, periodS: Math.max(dots * gapS, travelS) };
}

/**
 * Messages per second along an edge, as far as the broker's rates tell. Brokers count per
 * exchange and per queue, not per binding: a binding carries at most what its exchange routes
 * out and what its destination takes in.
 */
export function edgeRate(
  edge: TopologyEdge,
  source: NodeStats | undefined,
  target: NodeStats | undefined,
): number {
  switch (edge.kind) {
    case 'binding':
      return Math.min(source?.publishOut ?? 0, target?.publishIn ?? 0);
    case 'shovel':
      return edge.shovel?.state === 'running' ? (source?.deliver ?? 0) : 0;
    case 'publish':
      return edge.publishRate ?? 0;
    case 'consume':
      return source?.deliver ?? 0;
    default:
      return 0;
  }
}
