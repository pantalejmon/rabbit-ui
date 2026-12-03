import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron';

const REPOSITORY_URL = 'https://github.com/pantalejmon/rabbit-ui';

/** The native menu: the platform's standard menus plus help links. */
export function buildMenu(version: string): Menu {
  app.setAboutPanelOptions({
    applicationName: 'rabbit-ui',
    applicationVersion: version,
    website: REPOSITORY_URL,
  });
  const mac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: 'appMenu' } as const] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        {
          label: 'Documentation',
          click: () => void shell.openExternal(`${REPOSITORY_URL}#readme`),
        },
        {
          label: 'Report an issue',
          click: () => void shell.openExternal(`${REPOSITORY_URL}/issues`),
        },
        ...(mac ? [] : [{ type: 'separator' } as const, { role: 'about' } as const]),
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}
