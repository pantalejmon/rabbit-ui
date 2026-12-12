import type { ShovelStatus } from '../management/resources.dto.js';
import type { ShovelValue } from './form.dto.js';

export type ShovelState = 'running' | 'starting' | 'terminated' | 'pending' | 'unknown';

export interface ShovelRow {
  name: string;
  vhost: string;
  type: 'dynamic' | 'static';
  /** Redacted definition. Missing for static shovels and when the user may not read parameters. */
  definition?: ShovelValue;
  status?: ShovelStatus;
  /** `pending` = defined, but the broker reports no status yet (still connecting). */
  state: ShovelState;
}
