/*
 * Contract between apps/server and packages/ui. Type-only – both sides import
 * these so a change breaks the build instead of the runtime.
 */
import type { ApiProblem } from '../platform/api-problem.dto.js';
import type { Capabilities } from '../capabilities/capabilities.dto.js';
import type { Role } from '../platform/access.dto.js';

export type EnvironmentTag = 'dev' | 'test' | 'staging' | 'prod' | 'other';

export interface TlsSettings {
  /** PEM file with CA certificates to trust (server-side path). */
  caFile?: string;
  certFile?: string;
  keyFile?: string;
  /** Disables certificate verification. Development only. */
  insecureSkipVerify?: boolean;
}

/** Credentials for a Prometheus server, as in an edit: a missing secret keeps the saved one. */
export type PrometheusServerAuthInput =
  | { type: 'basic'; username: string; password?: string }
  | { type: 'bearer'; token?: string }
  | { type: 'none' };

/** A Prometheus server the graph's stats come from (docs/topology.md#prometheus-server). */
export interface PrometheusServerInput {
  url: string;
  /** Label matchers picking the cluster's series, e.g. `rabbitmq_cluster="prod-eu"`. */
  selector?: string;
  auth: PrometheusServerAuthInput;
}

/** Connection as the UI sees it – never contains secrets. */
export interface ConnectionSummary {
  id: string;
  name: string;
  managementUrl: string;
  amqpUrl?: string;
  /** `rabbitmq_prometheus` listeners, one per node: graph stats come from there (docs/topology.md#prometheus). */
  prometheusUrls?: string[];
  prometheusServer?: {
    url: string;
    selector: string;
    auth: { type: 'basic'; username: string } | { type: 'bearer' } | { type: 'none' };
  };
  environment: EnvironmentTag;
  color?: string;
  readOnly: boolean;
  /**
   * `config` entries come from the config file / env, `kubernetes` ones are discovered
   * `RabbitmqCluster`s (docs/kubernetes.md#discovery); neither can be edited in the UI.
   */
  source: 'config' | 'user' | 'kubernetes';
  auth: { type: 'basic'; username: string } | { type: 'bearer' } | { type: 'none' };
  tls?: Omit<TlsSettings, 'keyFile'> & { hasClientCert?: boolean };
  /** The signed-in user's rabbit-ui role on this connection (docs/configuration.md#access-control). */
  role?: Role;
}

/** Payload to create / update / test a connection. */
export interface ConnectionInput {
  /** Existing connection id – when testing an edit, missing secrets are taken from it. */
  id?: string;
  name: string;
  managementUrl: string;
  amqpUrl?: string;
  prometheusUrls?: string[];
  prometheusServer?: PrometheusServerInput;
  environment?: EnvironmentTag;
  color?: string;
  readOnly?: boolean;
  auth:
    | { type: 'basic'; username: string; password?: string }
    | { type: 'bearer'; token?: string }
    | { type: 'none' };
  tls?: TlsSettings;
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
  /**
   * How saved connections keep their passwords: encrypted with the operating system's keychain
   * (desktop app), or in a file only the server's user may read. Absent when nothing is saved.
   */
  secretStorage?: 'keychain' | 'file';
  /**
   * The saved connections could not be read at start – encrypted with another keychain, or
   * damaged – and were moved aside under this name in the data directory.
   */
  unreadableConnectionsFile?: string;
  /** Desktop app: where the server writes its log (docs/desktop.md#logs). */
  logFile?: string;
  /** Desktop app: `POST /api/log-file/reveal` shows the log in the system's file manager. */
  canRevealLogFile?: boolean;
}

/** `GET /api/kubernetes-discovery`: how the last look for `RabbitmqCluster`s went. */
export interface KubernetesDiscoveryStatus {
  enabled: boolean;
  /** Clusters offered as connections after the last successful refresh. */
  clusters: number;
  /** Clusters left out and why, e.g. a secret the service account may not read. */
  notes: string[];
  /** Why the last refresh failed; the connections found before stay. */
  error?: string;
  lastRunAt?: string;
}
