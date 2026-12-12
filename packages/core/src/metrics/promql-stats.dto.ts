import type { NodeStats } from '../topology/model.dto.js';
import type { Sample } from './prometheus-text.dto.js';

export interface PromqlQueries {
  /** Queue counts, the largest per queue and metric name – both name styles. */
  counts: string;
  /** Every counter's rate in both name styles, per object, told apart by `rabbit_ui_rate`. */
  rates: string;
  /** The RabbitMQ versions reporting: traffic counters exist from 4.0. */
  versions: string;
}

export interface PromqlAnswers {
  counts: readonly Sample[];
  rates: readonly Sample[];
  versions: readonly Sample[];
}

export interface PromqlStats {
  stats: Map<string, NodeStats>;
  /** Every reporting node runs RabbitMQ 4.0+, so the rates are there. */
  traffic: boolean;
}
