import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron';

const REPOSITORY_URL = 'https://github.com/pantalejmon/rabbit-ui';

/**
 * The macOS menu bar: the standard menus – without them the system gives no Cmd+C, Cmd+Q and
 * the like – plus help links. Other platforms have no menu (docs/desktop.md#window).
 */
export function buildMacMenu(version: string, showServerLog: () => void): Menu {
  app.setAboutPanelOptions({
    applicationName: 'rabbit-ui',
    applicationVersion: version,
    website: REPOSITORY_URL,
  });
  const template: MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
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
        { type: 'separator' },
        { label: 'Show server log', click: showServerLog },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}
