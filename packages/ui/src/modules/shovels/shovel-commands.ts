import { Waypoints } from 'lucide-react';
import { sectionHref } from '@platform/shell/navigation.logic';
import { shovelKey } from './list/ShovelsTable';
import { STATE_LABEL } from './shovel-state';
import { shovelsApi } from './shovels.api';
import type { CommandSource } from '@platform/shell/palette/commands.dto';

/** Every shovel of the connection, opening its editor (`?shovel=` deep link). */
export const shovelCommands: CommandSource = {
  key: ({ connId }) => ['shovels', connId],
  load: async ({ connId }) => {
    const { rows } = await shovelsApi.list(connId);
    return rows.map((row) => ({
      id: `shovel:${shovelKey(row)}`,
      group: 'Shovels',
      label: row.name,
      detail: `${row.vhost} · ${STATE_LABEL[row.state].toLowerCase()}`,
      icon: Waypoints,
      href: `${sectionHref(connId, 'shovels')}?${new URLSearchParams({ vhost: row.vhost, shovel: shovelKey(row) })}`,
    }));
  },
};
