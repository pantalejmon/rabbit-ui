import type { ViewFilters } from './view-filters.dto';

export interface ToolbarState {
  search: string;
  filters: ViewFilters;
  grouping: boolean;
  simulating: boolean;
  editing: boolean;
  canEdit: boolean;
  findings: number;
  showFindings: boolean;
}

export interface ToolbarActions {
  setSearch: (text: string) => void;
  setFilters: (filters: ViewFilters) => void;
  toggleGrouping: () => void;
  toggleSimulator: () => void;
  toggleEditing: () => void;
  create: (kind: 'exchange' | 'queue') => void;
  toggleFindings: () => void;
  resetLayout: () => void;
}
