/** How the navigation rail is shown – for what a module puts into it. */
export interface RailState {
  collapsed: boolean;
  /** False on narrow screens, where the rail stays collapsed. */
  canExpand: boolean;
}
