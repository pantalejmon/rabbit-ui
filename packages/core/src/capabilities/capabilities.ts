import type { ManagementClient } from '../management/client.js';
import { isManagementApiError } from '../management/errors.js';
import type { Overview, WhoAmI } from '../management/resources.js';

export type FeatureId =
  | 'topology.read'
  | 'topology.write'
  | 'nodes'
  | 'policies.write'
  | 'shovels.status'
  | 'shovels.manage'
  | 'federation'
  | 'events'
  | 'messageRates'
  | 'definitions.export'
  | 'prometheus';

export type FeatureStatus = 'available' | 'unavailable' | 'unknown';

export interface Feature {
  id: FeatureId;
  label: string;
  status: FeatureStatus;
  /** Why the feature is unavailable / unknown, or a caveat when available. */
  note?: string;
}

export interface Capabilities {
  broker: {
    product: string;
    version: string;
    managementVersion: string;
    erlangVersion?: string | undefined;
    clusterName: string;
    node: string;
  };
  user: { name: string; tags: string[] };
  /** `null` when the user may not list nodes (needs `monitoring`) and plugins were probed instead. */
  plugins: string[] | null;
  exchangeTypes: string[];
  features: Record<FeatureId, Feature>;
  detectedAt: string;
}

export const USER_TAGS = ['administrator', 'monitoring', 'policymaker', 'management'] as const;

export function normaliseTags(tags: WhoAmI['tags']): string[] {
  const list = Array.isArray(tags) ? tags : tags.split(',');
  return list.map((tag) => tag.trim()).filter(Boolean);
}

/** Tags implied by the RabbitMQ tag hierarchy. */
export function effectiveTags(tags: string[]): Set<string> {
  const set = new Set(tags);
  if (set.has('administrator')) {
    USER_TAGS.forEach((tag) => set.add(tag));
  }
  if (set.has('monitoring') || set.has('policymaker')) {
    set.add('management');
  }
  return set;
}

interface DetectInput {
  overview: Overview;
  whoami: WhoAmI;
  plugins: string[] | null;
  /** Result of probing `/api/shovels` when plugins are unknown. */
  shovelProbe?: FeatureStatus;
}

/** Pure part of capability detection – unit-testable without a broker. */
export function evaluateCapabilities(input: DetectInput): Capabilities {
  const { overview, whoami, plugins } = input;
  const tags = normaliseTags(whoami.tags);
  const has = effectiveTags(tags);
  const plugin = (name: string): FeatureStatus =>
    plugins === null ? 'unknown' : plugins.includes(name) ? 'available' : 'unavailable';

  const features = {} as Record<FeatureId, Feature>;
  const set = (id: FeatureId, label: string, status: FeatureStatus, note?: string) => {
    features[id] = note === undefined ? { id, label, status } : { id, label, status, note };
  };
  const needTag = (tag: string) =>
    `Requires the "${tag}" user tag (you have: ${tags.join(', ') || 'none'})`;
  const needPlugin = (name: string) => `Plugin ${name} is not enabled`;

  /** Combines a plugin check with a tag check. */
  const both = (
    pluginStatus: FeatureStatus,
    tag: string,
    pluginName: string,
  ): [FeatureStatus, string?] => {
    if (!has.has(tag)) {
      return ['unavailable', needTag(tag)];
    }
    if (pluginStatus === 'unavailable') {
      return ['unavailable', needPlugin(pluginName)];
    }
    if (pluginStatus === 'unknown') {
      return ['unknown', `Cannot verify that ${pluginName} is enabled`];
    }
    return ['available'];
  };

  set(
    'topology.read',
    'Browse topology',
    has.has('management') ? 'available' : 'unavailable',
    has.has('management')
      ? 'Limited to vhosts the user has permissions for'
      : needTag('management'),
  );
  set(
    'topology.write',
    'Edit topology',
    has.has('management') ? 'available' : 'unavailable',
    has.has('management') ? 'Subject to per-vhost "configure" permissions' : needTag('management'),
  );
  set(
    'nodes',
    'Node health',
    has.has('monitoring') ? 'available' : 'unavailable',
    has.has('monitoring') ? undefined : needTag('monitoring'),
  );
  set(
    'policies.write',
    'Edit policies & parameters',
    has.has('policymaker') ? 'available' : 'unavailable',
    has.has('policymaker') ? undefined : needTag('policymaker'),
  );

  const shovelMgmt =
    plugins === null && input.shovelProbe
      ? input.shovelProbe
      : plugin('rabbitmq_shovel_management');
  set(
    'shovels.status',
    'Shovel status',
    ...both(shovelMgmt, 'monitoring', 'rabbitmq_shovel_management'),
  );
  set(
    'shovels.manage',
    'Create & edit shovels',
    ...both(plugin('rabbitmq_shovel'), 'policymaker', 'rabbitmq_shovel'),
  );
  set(
    'federation',
    'Federation',
    ...both(
      plugin('rabbitmq_federation_management'),
      'management',
      'rabbitmq_federation_management',
    ),
  );

  const events = plugin('rabbitmq_event_exchange');
  set(
    'events',
    'Live topology events',
    events,
    events === 'available'
      ? 'Needs an AMQP URL on the connection'
      : events === 'unknown'
        ? 'Cannot verify that rabbitmq_event_exchange is enabled – falling back to polling'
        : `${needPlugin('rabbitmq_event_exchange')} – falling back to polling`,
  );

  const ratesOff = overview.disable_stats === true || overview.rates_mode === 'none';
  set(
    'messageRates',
    'Message rates',
    ratesOff ? 'unavailable' : 'available',
    ratesOff ? 'Management metrics collection is disabled on this broker' : undefined,
  );
  set(
    'definitions.export',
    'Definitions export',
    has.has('administrator') ? 'available' : 'unavailable',
    has.has('administrator') ? undefined : needTag('administrator'),
  );

  const prometheusListener = overview.listeners?.some((listener) =>
    listener.protocol.includes('prometheus'),
  );
  const prom = prometheusListener ? 'available' : plugin('rabbitmq_prometheus');
  set(
    'prometheus',
    'Prometheus endpoint',
    prom,
    prom === 'unavailable' ? needPlugin('rabbitmq_prometheus') : undefined,
  );

  return {
    broker: {
      product: overview.product_name ?? 'RabbitMQ',
      version: overview.product_version ?? overview.rabbitmq_version,
      managementVersion: overview.management_version,
      erlangVersion: overview.erlang_version,
      clusterName: overview.cluster_name,
      node: overview.node,
    },
    user: { name: whoami.name, tags },
    plugins,
    exchangeTypes: (overview.exchange_types ?? []).map((exchangeType) => exchangeType.name),
    features,
    detectedAt: new Date().toISOString(),
  };
}

/**
 * Detects broker version, user tags, enabled plugins and – from those – which
 * rabbit-ui features can work. Only `overview` and `whoami` are mandatory;
 * everything else degrades to `unknown`.
 */
export async function detectCapabilities(
  client: ManagementClient,
  signal?: AbortSignal,
): Promise<Capabilities> {
  const [overview, whoami] = await Promise.all([client.overview(signal), client.whoami(signal)]);

  let plugins: string[] | null = null;
  try {
    const nodes = await client.nodes(signal);
    const lists = nodes
      .map((node) => node.enabled_plugins)
      .filter((node): node is string[] => Array.isArray(node));
    if (lists.length > 0) {
      plugins = [...new Set(lists.flat())].sort();
    }
  } catch (error) {
    if (
      !isManagementApiError(error) ||
      (error.kind !== 'forbidden' && error.kind !== 'unauthorized')
    ) {
      throw error;
    }
  }

  let shovelProbe: FeatureStatus | undefined;
  if (plugins === null) {
    shovelProbe = await probe(() => client.shovels(undefined, signal));
  }

  return evaluateCapabilities({
    overview,
    whoami,
    plugins,
    ...(shovelProbe ? { shovelProbe } : {}),
  });
}

async function probe(fn: () => Promise<unknown>): Promise<FeatureStatus> {
  try {
    await fn();
    return 'available';
  } catch (error) {
    if (isManagementApiError(error) && error.kind === 'not_found') {
      return 'unavailable';
    }
    if (
      isManagementApiError(error) &&
      (error.kind === 'forbidden' || error.kind === 'unauthorized')
    ) {
      return 'unknown';
    }
    throw error;
  }
}
