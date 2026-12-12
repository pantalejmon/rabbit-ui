export interface FlowAnimation {
  /** Seconds a dot takes from source to target. */
  travelS: number;
  /** Seconds between two dots – 1 / rate while dots stand for single messages. */
  gapS: number;
  dots: number;
  /** Each dot repeats after `dots × gapS`, invisible once it arrived. */
  periodS: number;
}
