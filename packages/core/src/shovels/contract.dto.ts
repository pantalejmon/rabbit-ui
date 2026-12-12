import type { ShovelRow } from './list.dto.js';
import type { ShovelValue } from './form.dto.js';

export interface ShovelListResponse {
  rows: ShovelRow[];
  /** False when the user may not read runtime parameters (needs `policymaker`). */
  definitionsAvailable: boolean;
  /** False when status is unavailable (needs `monitoring` + rabbitmq_shovel_management). */
  statusAvailable: boolean;
  notes: string[];
}

export interface ShovelSaveRequest {
  /** Parameter value; URIs may contain `***` for unchanged passwords. */
  value: ShovelValue;
}

export interface ShovelCheckRequest {
  vhost: string;
  /** Existing shovel name – lets the server restore masked passwords. */
  name?: string;
  value: ShovelValue;
}

export interface ShovelCheckStep {
  endpoint: 'source' | 'destination';
  /** Redacted URI the step refers to. */
  uri: string;
  check: 'uri' | 'connect' | 'vhost' | 'queue' | 'exchange' | 'tls';
  status: 'ok' | 'warn' | 'fail' | 'skip';
  message: string;
  hint?: string;
}

export interface ShovelCheckResult {
  steps: ShovelCheckStep[];
  /** Where the checks ran – remote endpoints are tested from rabbit-ui's network. */
  note: string;
}
