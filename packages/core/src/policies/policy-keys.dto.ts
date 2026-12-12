import type { ArgType } from '../topology/queue-arguments.dto.js';

export interface PolicyKeySpec {
  key: string;
  type: ArgType;
  options?: readonly string[];
  /** `queues` covers all queue types unless narrowed. */
  appliesTo: 'queues' | 'exchanges' | 'all';
  help: string;
  /** Operator policies only accept a subset of keys. */
  operator?: boolean;
}
