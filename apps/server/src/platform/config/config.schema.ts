import { isLabelSelector } from '@rabbit-ui/core/metrics/promql-stats.logic';
import { ROLES } from '@rabbit-ui/core/platform/access.logic';
import { z } from 'zod';
import { authConfigSchema } from './auth-config.schema.js';
export const environment = z.enum(['dev', 'test', 'staging', 'prod', 'other']);

/** One `rabbitmq_prometheus` listener per cluster node (docs/topology.md#prometheus). */
export const MAX_PROMETHEUS_URLS = 32;

function isPlainHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

export const prometheusUrlsSchema = z
  .array(
    z.string().refine(isPlainHttpUrl, 'must be an http:// or https:// URL without credentials'),
  )
  .max(MAX_PROMETHEUS_URLS);

/** Longest label selector accepted – a few matchers, not a query. */
export const MAX_SELECTOR_LENGTH = 1000;

/** docs/topology.md#prometheus-server: stats from a Prometheus server that scrapes the cluster. */
export const prometheusServerSchema = z
  .object({
    url: z
      .string()
      .refine(isPlainHttpUrl, 'must be an http:// or https:// URL without credentials'),
    /** Label matchers picking this cluster's series, e.g. `rabbitmq_cluster="prod-eu"`. */
    selector: z
      .string()
      .max(MAX_SELECTOR_LENGTH)
      .refine(
        isLabelSelector,
        'must be label matchers without braces, e.g. job="rabbitmq", cluster="prod"',
      )
      .default(''),
    username: z.string().optional(),
    password: z.string().optional(),
    passwordFile: z.string().optional(),
    token: z.string().optional(),
    tokenFile: z.string().optional(),
  })
  .strict()
  .refine(
    (prometheusServer) =>
      !(
        prometheusServer.username !== undefined &&
        (prometheusServer.token ?? prometheusServer.tokenFile) !== undefined
      ),
    {
      message: 'use either username and password or a token',
    },
  );

const tlsSchema = z
  .object({
    caFile: z.string().optional(),
    certFile: z.string().optional(),
    keyFile: z.string().optional(),
    insecureSkipVerify: z.boolean().optional(),
  })
  .strict();

export const connectionConfigSchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-_]*$/i, 'id may contain letters, digits, "-" and "_"')
      .optional(),
    name: z.string().min(1),
    managementUrl: z.string().min(1),
    amqpUrl: z.string().optional(),
    prometheusUrls: prometheusUrlsSchema.optional(),
    prometheusServer: prometheusServerSchema.optional(),
    username: z.string().optional(),
    password: z.string().optional(),
    passwordFile: z.string().optional(),
    token: z.string().optional(),
    tokenFile: z.string().optional(),
    environment: environment.default('other'),
    color: z
      .string()
      .regex(/^#[0-9a-f]{3,8}$/i)
      .optional(),
    readOnly: z.boolean().default(false),
    timeoutMs: z.number().int().positive().optional(),
    tls: tlsSchema.optional(),
  })
  .strict()
  .refine((connection) => !(connection.prometheusUrls?.length && connection.prometheusServer), {
    message: 'take stats from either prometheusUrls or prometheusServer, not both',
  });

export const names = z.array(z.string().min(1).max(256)).max(1000);

/** docs/configuration.md#access-control. Absent: everyone signed in may do everything. */
const accessSchema = z
  .object({
    defaultRole: z.enum(ROLES).default('viewer'),
    rules: z
      .array(
        z
          .object({
            role: z.enum(ROLES),
            users: names.optional(),
            groups: names.optional(),
            /** Connection ids; the rule applies to all connections when unset. */
            connections: names.optional(),
          })
          .strict()
          .refine((rule) => (rule.users?.length ?? 0) + (rule.groups?.length ?? 0) > 0, {
            message: 'name the users or groups the rule is for',
          }),
      )
      .max(1000)
      .default([]),
  })
  .strict()
  .optional();

/** Look up and down for clusters no more often than this. */
export const MIN_DISCOVERY_INTERVAL_SECONDS = 15;

/** docs/kubernetes.md#discovery: `RabbitmqCluster`s of the Cluster Operator as connections. */
const kubernetesSchema = z
  .object({
    discovery: z
      .object({
        enabled: z.boolean().default(false),
        /** Empty: every namespace. */
        namespaces: z.array(z.string().min(1).max(253)).max(100).default([]),
        intervalSeconds: z.number().int().min(MIN_DISCOVERY_INTERVAL_SECONDS).default(60),
        /** For connections without a `rabbit-ui.io/read-only` annotation. */
        readOnly: z.boolean().default(true),
        /** For connections without a `rabbit-ui.io/environment` annotation. */
        environment: environment.default('other'),
        /** Outside a pod, e.g. `kubectl proxy` at http://127.0.0.1:8001. */
        apiUrl: z.string().url().optional(),
        tokenFile: z.string().optional(),
        caFile: z.string().optional(),
      })
      .strict()
      .prefault({}),
  })
  .strict()
  .prefault({});

export const configSchema = z
  .object({
    server: z
      .object({
        host: z.string().default('127.0.0.1'),
        port: z.number().int().min(0).max(65535).default(15680),
        /** Rejects every write operation against brokers. */
        readOnly: z.boolean().default(false),
        /** Allows adding / editing connections from the UI. */
        allowConnectionEdit: z.boolean().default(true),
        /** Where UI-added connections are stored. Unset = in memory only. */
        dataDir: z.string().optional(),
        /** Directory with the built UI. Auto-detected when unset. */
        uiDir: z.string().optional(),
        logLevel: z
          .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
          .default('info'),
        /** Trust X-Forwarded-* from a reverse proxy (client address, HTTPS for Secure cookies). */
        trustProxy: z.boolean().default(false),
        /** Also append every audit entry to this file (JSON Lines). */
        auditFile: z.string().optional(),
      })
      .strict()
      .prefault({}),
    auth: authConfigSchema,
    access: accessSchema,
    connections: z.array(connectionConfigSchema).default([]),
    kubernetes: kubernetesSchema,
  })
  .strict();
