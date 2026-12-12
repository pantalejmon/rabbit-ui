import type { EdgeKind } from './model.dto.js';

export type Direction = 'both' | 'upstream' | 'downstream';

export interface ViewFilter {
  /** Hide the default exchange and its implicit bindings. Default true. */
  hideDefaultExchange?: boolean;
  /** Hide `amq.*` exchanges that have no bindings. Default true. */
  hideUnusedBuiltins?: boolean;
  hideExclusive?: boolean;
  hideAutoDelete?: boolean;
  edgeKinds?: readonly EdgeKind[];
  /** Case-insensitive substring or `/regex/`. Matching nodes plus their direct neighbours are shown. */
  search?: string;
  /**
   * Node ids shown whatever the other filters say – the object the user asked to see, e.g. an
   * `amq.*` exchange opened from the palette. The default exchange keeps its implicit bindings.
   */
  keep?: readonly string[];
}
