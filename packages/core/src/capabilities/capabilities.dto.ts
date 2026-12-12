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
