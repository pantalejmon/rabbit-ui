import type { Definitions } from '../management/resources.dto.js';
import type { DefinitionKind } from './diff.dto.js';
import type { AnyRecord } from './any-record.dto.js';

/** What a topology comparison looks at – users, permissions and vhosts are left out. */
export type CompareKind = Extract<
  DefinitionKind,
  'exchange' | 'queue' | 'binding' | 'policy' | 'parameter'
>;

export type CompareStatus = 'only-source' | 'only-target' | 'changed' | 'same';

/**
 * What an alignment file does with the item (docs/editing.md#compare):
 * `import` – included, the import creates or overwrites it; `recreate` – a queue or exchange
 * whose properties differ, which an import silently skips; `manual` – only in the target, or a
 * parameter whose password is masked; `none` – nothing to do.
 */
export type CompareAction = 'import' | 'recreate' | 'manual' | 'none';

export interface CompareItem {
  kind: CompareKind;
  /** `definitionKey` in the target's vhost. */
  key: string;
  label: string;
  status: CompareStatus;
  action: CompareAction;
  /** Top-level fields that differ (`changed` only), e.g. `arguments`, `definition`. */
  fields?: string[];
  /** The item as each side has it (the source's already moved into the target vhost). */
  source?: AnyRecord;
  target?: AnyRecord;
}

/** A live side of a comparison: the topology part of a definitions export, read without it. */
export interface TopologySnapshot {
  definitions: Definitions;
  /** What could not be read and why, e.g. policies without the `policymaker` tag. */
  notes: string[];
}

/** Which vhost of each side to compare; both or neither (whole clusters). */
export interface CompareScope {
  sourceVhost?: string | undefined;
  targetVhost?: string | undefined;
}
