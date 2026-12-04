# Desktop app

`apps/desktop` is rabbit-ui as a desktop app: Electron around the same server and the same UI
build. Nothing in the UI is desktop-specific – the window shows what a browser shows, with the
server running inside the app.

## Running it

From a checkout (packaged installers come with #56):

```sh
pnpm install
pnpm build
pnpm --filter @rabbit-ui/desktop start   # fetches the Electron binary on first use
```

`pnpm install` does not download Electron (about 100 MB) – only the desktop app needs it, so its
`start` and `test:e2e` scripts fetch it (`ignoredBuiltDependencies` in `pnpm-workspace.yaml`).

## How it works

- **Embedded server.** The main process starts the rabbit-ui server in its own process
  (`buildApp` from `@rabbit-ui/server/app`) on `127.0.0.1` and a port the operating system picks.
- **Per-start token.** The server runs in `auth.mode: desktop`, which a config file cannot choose:
  every `/api/` request needs `Authorization: Bearer <token>`, with a random token made at each
  start. Other programs on the machine and web pages in a browser reach the port but get 401.
  No CSRF token is needed – a browser never adds this header by itself.
- **Own scheme.** The window loads `rabbit-ui://app/`. The main process answers that scheme by
  forwarding each request to the server and adding the token on the way, so the page never sees
  it. The origin stays the same whatever port the server gets, so `localStorage` – theme,
  filters, layout – survives restarts. Server-sent events (live topology, tail) stream through.
- **Shutdown.** Quitting closes the server, which ends open event streams and broker
  connections; after 3 seconds the app quits regardless, so a broker that does not answer
  cannot hold it open.

## Configuration

The app keeps its data in the platform's user data directory:

| Platform | Directory                                 |
| -------- | ----------------------------------------- |
| Linux    | `~/.config/rabbit-ui`                     |
| macOS    | `~/Library/Application Support/rabbit-ui` |
| Windows  | `%APPDATA%\rabbit-ui`                     |

- Connections added or imported in the UI are saved there in `connections.json`, encrypted
  with the operating system's keychain ([below](#saved-connections)).
- An optional `rabbit-ui.config.yaml` there is read like the server's config file
  ([configuration.md](configuration.md)), as are the `RABBIT_UI_*` variables
  (`RABBIT_UI_CONFIG` names another file; the quick-start connection works). The app decides
  `server.host`, `server.port`, `server.trustProxy` and `auth` itself and ignores them there.
  `server.readOnly`, connections with `readOnly` or `environment: prod`, `access` and
  `auditFile` apply as in the server.
- The window's size, position and maximized state are kept in `window-state.json`. A position on
  a screen that is no longer attached is dropped, so the window never opens out of reach.
- `--user-data-dir=<dir>` starts the app with another data directory (the end-to-end test uses
  it).

An invalid config file stops the start with a dialog that says what to fix. The server's log
goes to the app's standard output.

## Saved connections

The app encrypts `connections.json` with Electron's `safeStorage`, which keeps its key in the
operating system's keychain: the macOS Keychain, Windows DPAPI, and on Linux GNOME Keyring
(libsecret) or KWallet. The whole list is encrypted – passwords and tokens, but also URLs that
carry credentials – and the file records which keychain sealed it.

- **No keychain.** On Linux without a running keyring (a bare window manager, a server without a
  desktop) Electron would only obfuscate the data, so the app does not pretend: the file stays
  plain JSON with mode `0600`, and the Connections page says _Saved passwords are not
  encrypted_. Installing and unlocking GNOME Keyring or KWallet and restarting the app turns
  encryption on.
- **Upgrades.** A plain file – saved before encryption, or while no keychain was there – is
  encrypted the first time the app starts with a keychain. When the keychain rotates its key,
  the file is encrypted again with the new one.
- **A file that cannot be read** – copied from another machine or user, its keychain entry
  deleted, damaged – is not overwritten. The app renames it to
  `connections.unreadable-<time>.json` next to it, starts with no saved connections and says so
  on the Connections page. Copying the file back where its keychain is restores the
  connections.
- To move connections to another machine use [export and import](configuration.md#import-and-export):
  the file holds no secrets, so each connection needs its password again.

The server (`rabbit-ui` without the app) has no keychain: its `dataDir/connections.json` is
plain JSON with mode `0600`, as before.

## Security

- The page has no Node.js and no Electron: `contextIsolation`, `sandbox`, no `nodeIntegration`,
  no preload script, no `<webview>`.
- A Content-Security-Policy on every response allows scripts, styles, fonts, workers and
  connections from the app only; inline scripts are refused (the theme script is a file for
  this reason). Inline style attributes stay allowed – React Flow positions nodes with them.
- The window cannot navigate away from `rabbit-ui://app` or open other windows. Links to
  `https:`, `http:` and `mailto:` open in the system browser; anything else (`file:`, custom
  protocols) is dropped.
- Permission requests (camera, notifications, …) are refused, except writing to the clipboard
  for the copy buttons.
- One instance at a time: a second start focuses the running window instead of starting a
  second server over the same saved connections.

## Window and menu

The native menu has the platform's File, Edit, View and Window menus – View holds reload, zoom,
full screen and the developer tools – and Help with links to the documentation, the issue
tracker and, outside macOS, About. On macOS the app keeps running when its window closes, as
macOS apps do; elsewhere closing the window quits.

## Tests

- `pnpm --filter @rabbit-ui/desktop test` – the pure parts: navigation rules, the scheme-to-server
  URL mapping, the security headers, restoring the window state, the server config.
- `pnpm --filter @rabbit-ui/desktop test:e2e` – starts the built app with Playwright and checks
  that the UI loads signed in from `rabbit-ui://app`, the page has no Node, the CSP holds, the
  server refuses requests without the token, links leave for the system browser, the page warns
  when saved passwords cannot be encrypted, and an export imports again without secrets. Needs
  `pnpm build` first; on Linux without a display run it under `xvfb-run -a`. CI does both.

## Limitations

- No installers or auto-update yet (#56); run it from a checkout.
- On Linux without GNOME Keyring or KWallet, saved passwords are protected by file permissions
  only ([saved connections](#saved-connections)).
- Encryption with a real keychain is not covered by CI: the Linux runners have none, so the
  tests use a stand-in vault for the file handling and check the warning without a keychain.
- Developer tools are available from the View menu. They show requests without the token – it
  is added outside the page – but they do show broker data, as a browser's would.
