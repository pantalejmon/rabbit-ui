import type { Definitions } from '@rabbit-ui/core/management/resources.dto';

/** One side of a comparison: a vhost (or all) of a saved connection, or a definitions file. */
export type CompareSource =
  | { type: 'connection'; connId: string; vhost: string }
  | { type: 'file'; name: string; definitions: Definitions; vhost: string };
