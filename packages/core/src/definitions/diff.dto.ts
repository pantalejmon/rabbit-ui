export type DefinitionKind =
  'vhost' | 'user' | 'permission' | 'exchange' | 'queue' | 'binding' | 'policy' | 'parameter';

export type DiffStatus = 'create' | 'same' | 'update' | 'conflict';

export interface DiffItem {
  kind: DefinitionKind;
  /** Stable key, unique per kind. */
  key: string;
  label: string;
  status: DiffStatus;
  /** Why it is a conflict / what changes. */
  detail?: string;
}
