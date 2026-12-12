import type { StatsStore } from '../live/stats.store';
import type { ExplorerRow } from './explorer-rows.dto';

export interface RowProps {
  row: ExplorerRow;
  store: StatsStore;
}
