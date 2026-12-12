import type { RouteResult } from '@rabbit-ui/core/topology/routing.dto';

/** Where a draft would land, with the queue names in the order shown. */
export interface PredictedRoute {
  route: RouteResult;
  names: string[];
}
