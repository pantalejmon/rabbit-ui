import type { FederationLink } from '../management/resources.dto.js';
import type { UpstreamRow, UpstreamSetRow } from './overview.dto.js';

/** `GET /api/connections/:id/federation` */
export interface FederationListResponse {
  upstreams: UpstreamRow[];
  sets: UpstreamSetRow[];
  links: FederationLink[];
  /** False when the user may not read runtime parameters (needs `policymaker`). */
  definitionsAvailable: boolean;
  /** False without `rabbitmq_federation_management` or the `monitoring` tag. */
  linksAvailable: boolean;
  /** Why something is missing, for the page to show. */
  notes: string[];
}

/** `PUT …/federation/upstreams/:vhost/:name` and `…/upstream-sets/:vhost/:name` */
export interface FederationSaveRequest {
  value: unknown;
}
