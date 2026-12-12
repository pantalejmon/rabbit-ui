import type { ShovelValue } from '@rabbit-ui/core/shovels/form.dto';

/** File format of a shovel export: the parameter values, passwords masked by the server. */
export interface ExportedShovel {
  vhost: string;
  name: string;
  value: ShovelValue;
}

export interface ImportOutcome {
  label: string;
  error?: string;
}
