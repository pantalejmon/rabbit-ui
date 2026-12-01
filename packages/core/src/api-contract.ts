/*
 * Contract between apps/server and packages/ui. Type-only – both sides import
 * these so a change breaks the build instead of the runtime.
 */
import type { Capabilities } from './capabilities.js';
import type { ManagementErrorKind } from './errors.js';
import type { ShovelRow, ShovelValue } from './shovel/model.js';
import type { NodeStats, Topology } from './topology/model.js';

export type EnvironmentTag = 'dev' | 'test' | 'staging' | 'prod' | 'other';

export interface TlsSettings {
  /** PEM file with CA certificates to trust (server-side path). */
  caFile?: string;
  certFile?: string;
  keyFile?: string;
  /** Disables certificate verification. Development only. */
  insecureSkipVerify?: boolean;
}

/** Connection as the UI sees it – never contains secrets. */
export interface ConnectionSummary {
  id: string;
  name: string;
  managementUrl: string;
  amqpUrl?: string;
  environment: EnvironmentTag;
  color?: string;
  readOnly: boolean;
  /** `config` entries come from the config file / env and cannot be edited in the UI. */
  source: 'config' | 'user';
  auth: { type: 'basic'; username: string } | { type: 'bearer' } | { type: 'none' };
  tls?: Omit<TlsSettings, 'keyFile'> & { hasClientCert?: boolean };
}

/** Payload to create / update / test a connection. */
export interface ConnectionInput {
  /** Existing connection id – when testing an edit, missing secrets are taken from it. */
  id?: string;
  name: string;
  managementUrl: string;
  amqpUrl?: string;
  environment?: EnvironmentTag;
  color?: string;
  readOnly?: boolean;
  auth:
    | { type: 'basic'; username: string; password?: string }
    | { type: 'bearer'; token?: string }
    | { type: 'none' };
  tls?: TlsSettings;
}

/** Error body for every non-2xx response of the rabbit-ui server. */
export interface ApiProblem {
  error: ManagementErrorKind | 'validation' | 'read_only' | 'conflict' | 'not_found' | 'internal';
  message: string;
  /** HTTP status the broker answered with, when the error came from the broker. */
  upstreamStatus?: number;
  brokerReason?: string;
  details?: unknown;
}

export type TestConnectionResult =
  | { ok: true; latencyMs: number; capabilities: Capabilities }
  | { ok: false; latencyMs: number; problem: ApiProblem };

export interface AppMeta {
  name: string;
  version: string;
  /** Global read-only switch – write operations are rejected server-side. */
  readOnly: boolean;
  /** Whether connections may be added / edited from the UI. */
  allowConnectionEdit: boolean;
  /** Whether UI-added connections survive a restart. */
  persistentConnections: boolean;
}

/** How the server keeps a topology view up to date. */
export interface UpdateSource {
  /** `events`: structure changes come from rabbitmq_event_exchange; `polling`: everything is polled. */
  mode: 'events' | 'polling';
  /** Stats polling interval currently used by the server. */
  intervalMs: number;
  /** Why events are not used, when relevant. */
  note?: string;
}

/** Messages on `GET /api/connections/:id/topology/stream` (server-sent events, `event:` = `type`). */
export type TopologyStreamEvent =
  | { type: 'topology'; topology: Topology }
  | { type: 'stats'; stats: Record<string, NodeStats>; at: string }
  | { type: 'source'; source: UpdateSource }
  | { type: 'problem'; problem: ApiProblem };

// ------------------------------------------------------------------ shovels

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
