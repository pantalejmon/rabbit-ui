export type QueueKind = 'classic' | 'quorum' | 'stream';

export type ArgType = 'int' | 'string' | 'bool' | 'enum' | 'duration';

export interface ArgSpec {
  key: string;
  label: string;
  type: ArgType;
  /** Queue types the argument is valid for. */
  appliesTo: readonly QueueKind[];
  options?: readonly string[];
  unit?: string;
  help: string;
  /** The equivalent policy key, when one exists. */
  policyKey?: string;
}
