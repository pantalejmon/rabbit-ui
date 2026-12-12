# Desktop app

`apps/desktop` is rabbit-ui as a desktop app: Electron around the same server and the same UI
build. Nothing in the UI is desktop-specific – the window shows what a browser shows, with the
server running inside the app.

## Installers

Each release on GitHub ([Releases](https://github.com/pantalejmon/rabbit-ui/releases)) carries:

| Platform | File                                        | Notes                                         |
| -------- | ------------------------------------------- | --------------------------------------------- |
| macOS    | `rabbit-ui-<version>-mac-universal.dmg`     | Apple silicon and Intel in one app            |
| Windows  | `rabbit-ui-<version>-win-x64.exe`           | Installs for the current user, asks where     |
| Windows  | `rabbit-ui-<version>-win-x64-portable.exe`  | Runs without installing; no updates           |
| Linux    | `rabbit-ui-<version>-linux-x86_64.AppImage` | Runs as is (`chmod +x`); updates itself       |
| Linux    | `rabbit-ui-<version>-linux-amd64.deb`       | Debian, Ubuntu; install a newer one to update |

The `.zip` (macOS), `.blockmap` and `latest*.yml` files next to them are what the app downloads
when it [updates](#updates). The macOS `.zip` is also the app without an installer: unzip it and
run it from anywhere – as the AppImage on Linux.

The portable Windows `.exe` unpacks itself to a temporary folder on each start (a few seconds).
It keeps its data where the installed app does (`%APPDATA%\rabbit-ui`), so both share saved
connections, and it never updates itself – download the newer one.

### Unsigned builds

The installers are signed only when the repository has signing certificates
([below](#signing)). Until then the operating system warns once:

- **macOS** (Gatekeeper): _“rabbit-ui” cannot be opened because Apple cannot check it for
  malicious software_. Open it from Finder with right-click → **Open** → **Open**, or allow it in
  **System Settings → Privacy & Security**. A new version may ask once whether rabbit-ui may use
  its keychain entry (_rabbit-ui Safe Storage_) – choose **Always Allow**.
- **Windows** (SmartScreen): _Windows protected your PC_. Choose **More info → Run anyway**.
- **Linux**: no warning; an AppImage needs `chmod +x` and, on some distributions, `libfuse2`.

### From a checkout

```sh
pnpm install
pnpm build
pnpm --filter @rabbit-ui/desktop start      # fetches the Electron binary on first use
pnpm --filter @rabbit-ui/desktop package    # installers of this platform into apps/desktop/release
```

`pnpm install` does not download Electron (about 100 MB) – only the desktop app needs it, so its
`start` and `test:e2e` scripts fetch it (`ignoredBuiltDependencies` in `pnpm-workspace.yaml`).
`package` takes electron-builder's arguments: `--linux AppImage`, `--dir` (unpacked, no
installer), `--mac`, `--win`. It never publishes.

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
  `Accept-Encoding` is not forwarded: the server is local, and a body `net.fetch` already decoded
  must not reach the window still labelled as compressed.
- **Installed app.** electron-builder (`electron-builder.yml`) packs the compiled main process,
  the server and its production dependencies into the app archive; the built UI lies next to
  it in `resources/ui`, and the server is pointed there. The version is the app's version
  (`apps/server/package.json`), set at packaging time.
- **Shutdown.** Quitting closes the server, which ends open event streams and broker
  connections; after 3 seconds the app quits regardless, so a broker that does not answer
  cannot hold it open.

## Logs

The embedded server has no console, so it writes its log to `logs/server.log` in the data
directory (`log-file.logic.ts`, `prepareLogFile`): created with mode `0600`, one line per event as it
happens – written synchronously, so a crash keeps everything before it. A log larger than 5 MB at
start is moved to `server.log.1`, replacing the one before; the log never grows past two files.
Authorization and cookie headers are redacted as on every server.

_Requests_ in the status bar ([navigation.md](navigation.md#requests)) shows where the file is
and offers _Show in folder_ (`POST /api/log-file/reveal`, which opens only that file and exists
only in the app); on macOS the Help menu has _Show server log_ too.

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

## Updates

An installed app looks for a newer release on GitHub once per start, downloads it in the
background and installs it when the app quits; the system shows a notification when it is ready.
Nothing about you or your brokers is sent – the app only asks GitHub for its latest release.
Failing to check – offline, a proxy – is logged and changes nothing.

- **Where:** the installed Windows app, macOS (signed builds only – macOS refuses to update an
  unsigned app) and the Linux AppImage. A `.deb` is updated by installing the newer `.deb`
  (replacing a system package needs root); the portable Windows `.exe` by downloading the newer
  one (its launcher sets `PORTABLE_EXECUTABLE_DIR`, which turns updates off); a checkout never
  updates.
- **Off:** start the app with `RABBIT_UI_AUTO_UPDATE=false` (`0`, `no` and `off` work too), for
  example where software comes from a managed catalogue.
- Pre-releases (`v1.2.0-rc.1`) are published as such on GitHub and are not offered as updates to
  a stable version.

## Signing

The release workflow signs when these repository secrets exist, and builds unsigned otherwise:

| Secret                                                     | Used for                                              |
| ---------------------------------------------------------- | ----------------------------------------------------- |
| `MACOS_CERTIFICATE`, `MACOS_CERTIFICATE_PASSWORD`          | Developer ID Application certificate (`.p12`, base64) |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Notarization by Apple                                 |
| `WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD`      | Authenticode certificate (`.pfx`, base64)             |

## Releasing

Pushing a tag `v<version>` – the version in `apps/server/package.json` – runs
`.github/workflows/desktop-release.yml`: installers are built on macOS, Windows and Linux runners
and attached to the GitHub release of that tag, created with the tag's section of
`CHANGELOG.md` as its notes. The container image is published from the same tag
([configuration.md](configuration.md#docker)). Pull requests that change the packaging build
the installers without publishing them; they stay downloadable from the run for a week.

## Window

The window has no system title bar: the UI's top bar takes its place, as in VS Code. Dragging
the bar moves the window and double-clicking it maximizes; its controls (connection, vhost,
search, theme) stay clickable. The search box in the middle opens the command palette
([navigation.md](navigation.md)).

- **Windows:** Electron draws the minimize, maximize and close buttons over the bar's end
  (`titleBarOverlay`), so snap layouts work; the bar leaves room for them through the
  `titlebar-area-*` CSS variables. The buttons follow the theme: the UI sets its `theme-color` to
  the bar's colour and the main process recolours them on `did-change-theme-color`.
- **Linux:** Electron's buttons there are a fixed 24 px wide whatever the bar's height, so the UI
  draws its own, 46 px wide and as tall as the bar, as VS Code does. It asks the main process
  through the app scheme – `GET rabbit-ui://app/_window` for the state (maximized or not),
  `POST …/_window/minimize`, `…/toggle-maximize`, `…/close` – with no preload or IPC; anything
  else under `/_window` is 404, and only the window's own page can load the scheme.
- **Linux icon:** the taskbar shows the icon of the `.desktop` file matching the window's app
  id (`rabbit-ui`). The `.deb` installs one; an AppImage or a checkout has none, and Wayland
  showed a generic icon. The window therefore carries its own icon (`build/icon.png`, shipped in
  the app archive), which X11 and compositors with `xdg-toplevel-icon` (KDE Plasma 6) show.
- **Windows and Linux** have no menu; its shortcuts stay: `Ctrl+R`/`F5` reload,
  `Ctrl+=`/`Ctrl+-`/`Ctrl+0` zoom, `F11` full screen, `F12`/`Ctrl+Shift+I` developer tools.
  Copy and paste work without a menu.
- **macOS:** the window buttons sit at the left of the bar, before the rail's logo; a collapsed
  rail stays wide enough for them. The menu bar stays – macOS needs it for `Cmd+C`, `Cmd+Q` and
  the like – with File, Edit, View, Window and Help (documentation, issue tracker). The app
  keeps running when its window closes, as macOS apps do; elsewhere closing the window quits.

## Tests

- `pnpm --filter @rabbit-ui/desktop test` – the pure parts: navigation rules, the scheme-to-server
  URL mapping, the security headers, restoring the window state, the server config.
- `pnpm --filter @rabbit-ui/desktop test:e2e` – starts the built app with Playwright and checks
  that the UI loads signed in from `rabbit-ui://app`, the page has no Node, the CSP holds, the
  server refuses requests without the token, links leave for the system browser, the page warns
  when saved passwords cannot be encrypted, and an export imports again without secrets. Needs
  `pnpm build` first; on Linux without a display run it under `xvfb-run -a`.
  `RABBIT_UI_DESKTOP_EXECUTABLE=<path>` runs the same checks against an installed app – CI does
  both, the second against the unpacked Linux package (`package --linux dir`).

## Limitations

- Builds are x64 on Windows and Linux; ARM there is not built yet.
- Until the repository has signing certificates the installers are unsigned: macOS and Windows
  warn on first start ([unsigned builds](#unsigned-builds)), and macOS builds do not update
  themselves.
- CI starts only the Linux package in the end-to-end test; the macOS and Windows installers are
  built by the release workflow but not started there.
- On Linux without GNOME Keyring or KWallet, saved passwords are protected by file permissions
  only ([saved connections](#saved-connections)).
- Encryption with a real keychain is not covered by CI: the Linux runners have none, so the
  tests use a stand-in vault for the file handling and check the warning without a keychain.
- Developer tools are available from the View menu. They show requests without the token – it
  is added outside the page – but they do show broker data, as a browser's would.
