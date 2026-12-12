import { problemText } from '@platform/api/http.util';
import type { ShovelValue } from '@rabbit-ui/core/shovels/form.dto';
import type { ShovelRow } from '@rabbit-ui/core/shovels/list.dto';
import type { ExportedShovel, ImportOutcome } from './shovel-transfer.dto';

export function exportShovels(rows: readonly ShovelRow[]): ExportedShovel[] {
  return rows.flatMap((row) =>
    row.definition ? [{ vhost: row.vhost, name: row.name, value: row.definition }] : [],
  );
}

/** Saves each shovel of an export file; one failure does not stop the others. */
export async function importShovels(
  text: string,
  save: (vhost: string, name: string, value: ShovelValue) => Promise<unknown>,
): Promise<ImportOutcome[]> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return [{ label: 'File', error: `Not valid JSON: ${(error as Error).message}` }];
  }
  if (!Array.isArray(data)) {
    return [
      { label: 'File', error: 'Expected a list of { vhost, name, value }, as written by Export.' },
    ];
  }
  const outcomes: ImportOutcome[] = [];
  for (const item of data as ExportedShovel[]) {
    const label = `${item.vhost}/${item.name}`;
    try {
      await save(item.vhost, item.name, item.value);
      outcomes.push({ label });
    } catch (error) {
      outcomes.push({ label, error: problemText(error) });
    }
  }
  return outcomes;
}
