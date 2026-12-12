# Changelog

One version for the whole app (`apps/server/package.json`). Newest first.

## 0.37.7 – 2026-12-12

- README: an animated walkthrough (overview → graph → selected queue → routing simulator → command palette)
  replaces the still topology screenshot; `dev/record-flow.mjs` records it again after UI changes.

## 0.37.6 – 2026-12-12

- Code quality: the UI modules follow the rules too, and ESLint now enforces them on every TypeScript file
  in the repository – types in `*.dto.ts` (hook results are named: `GraphLayout`, `SelectionState`, …),
  one hook or component per concern, files named by role, no single-letter names, explicit return types.
  No behaviour change.

## 0.37.5 – 2026-12-12

- Code quality: the UI's `platform/` follows the rules – one hook per file (`useMeta`, `useSettings`, …),
  types in `*.dto.ts` (component props included), files named by role, no single-letter names, explicit
  return types. No behaviour change.

## 0.37.4 – 2026-12-12

- Code quality: the desktop app follows the rules – `EmbeddedServer` and `KeychainVault` are classes, types in
  `*.dto.ts`, files named by role, no single-letter names. No behaviour change.

## 0.37.3 – 2026-12-12

- Code quality: `packages/core` follows the rules too – types in `*.dto.ts`, domain functions in `*.logic.ts`,
  classes in their own files (`management.client.ts`, `stream.page.ts`, …), no single-letter names, explicit
  types on exported functions. Server and UI import from the new paths. No behaviour change.

## 0.37.2 – 2026-12-12

- Server: classes where state, dependencies or a multi-step procedure call for one – one `AmqpSession` for
  every short-lived AMQP connection (queue mover, stream reader, live tail, shovel check), the shovel check as
  `ShovelConnectivityCheck` with one `ShovelEndpointCheck` per end, `ConnectionClientFactory`, `TopologySource`
  and `ClientLayerSource`. No behaviour change.

## 0.37.1 – 2026-12-12

- Code quality: the rules agreed for the codebase are in CLAUDE.md and enforced by ESLint, starting with
  the server – files named after what they hold (`connection.registry.ts`, `caller.logic.ts`), exported
  types in `*.dto.ts`, no single-letter names, explicit types on exported functions. No behaviour change.

## 0.37.0 – 2026-12-12

- Desktop: the embedded server writes its log to `logs/server.log` in the data directory (one
  older file kept); _Requests_ shows where and opens the folder, and macOS has Help > _Show
  server log_ (#136).

## 0.36.0 – 2026-12-12

- Requests log: _Requests_ in the status bar lists the last 500 Management API and Prometheus
  calls made for you – method, path, status, time and the broker's reason, with a failed-only
  filter. No bodies are kept; admins see every user's calls (#136).

## 0.35.3 – 2026-12-12

- Messages: the templates bar stays on one line at 1 280 px (#133).
- Policies: a row opens the editor and _Delete_ moves into it, as on the other list pages.
- Escape in a confirmation opened from a drawer closes only the confirmation, not the drawer too.
- Topology: _Reset layout_ offers _Undo_ for a few seconds; the clients layer says when no
  client is connected; _Copy link_ in the side panel, and `&hops=` next to `?focus=` (#135).
- A _Skip to content_ link is the first Tab stop on every page (#135).

## 0.35.2 – 2026-12-12

- Topology side panel: live figures come first and editing comes last; a queue with a length
  limit shows ready messages against it as a meter, saying where the limit comes from; sparklines
  print their range, and a flat series draws a line, not a full block (#128).

## 0.35.1 – 2026-12-12

- Topology: the side panel offers edit, bind, purge and delete only in edit mode; outside it a
  _Turn on Edit_ button stands in their place (#129).

## 0.35.0 – 2026-12-12

- Routing simulator: the trace names the bindings each exchange matched and where they lead (#132).
- Messages: the publish result names the queues the batch reached, linked to Peek; a dead-lettered
  message offers _Move messages back to <queue>_, which opens Move filled in (#133).
- Focus: the hop buttons show how many objects each depth brings, and a link from the palette or
  the explorer opens the deepest readable focus (at most 40 objects, else one hop) (#131).
- Shovels: the editor of a terminated shovel runs the connectivity check on opening, and the
  definition preview wraps long URIs and commands (#134).

## 0.34.2 – 2026-12-12

- Live topology: a stats tick carries only the nodes whose figures changed – under 1 KB instead
  of 583 KB on an idle 5 000-queue vhost; sparklines still advance every tick (#125).
- Graph: edge labels are no longer cut off under the cards – the gap between layers follows the
  widest label, and longer ones end in an ellipsis with the full text as tooltip (#130).
- Graph: fitting keeps room for the zoom controls and the legend, which covered the first nodes
  of a large graph (#127).

## 0.34.1 – 2026-12-12

- The UI is served precompressed (brotli and gzip, made at build time): about 0.56 MB instead of
  2.4 MB per first load, the layout worker included (#124).
- Live topology ticks between structure refreshes read queues with the stats columns only – a
  third of the bytes from the broker on large vhosts (#126).

## 0.34.0 – 2026-12-12

Large vhosts (#121, #122, #123):

- Above 1 500 objects the graph opens grouped by name prefix, with a notice and _Show all objects_ –
  5 000 queues show in ~2 s instead of ~22 s.
- Showing the default exchange no longer stalls the layout: its implicit binding to every queue is
  drawn but left out of the layout (1 000 queues: ~2.6 s instead of over five minutes).
- Layouts run one at a time with only the newest waiting, so quick structure changes no longer
  queue up stale layouts.

## 0.33.2 – 2026-12-11

- Dependencies: typescript-eslint 8.75.0, @fontsource-variable/inter and jetbrains-mono 5.3.1,
  @tanstack/react-query 5.108.7, lucide-react 1.89.0, vite 8.4.2; CI on actions/setup-node 7,
  actions/setup-python 7, actions/upload-artifact and download-artifact 7,
  docker/setup-buildx-action 4 and azure/setup-helm 5.

## 0.33.1 – 2026-12-11

- README: a new introduction, the current status and a gallery of fresh screenshots – topology,
  overview with _Needs attention_, routing simulator, dead letters, command palette, shovel editor
  and the light theme.

## 0.33.0 – 2026-12-11

- Overview: **Needs attention** – queues not running, terminated shovels, failing federation
  links and queues with ready messages but no consumer, worst first, each a link to the graph or
  editor. Worked out on the server, so a large broker sends a few hundred bytes.
- Topology: **bind from the side panel** – _Bind to…_ / _Bind from an exchange…_ pick the other end
  from a filtered list (Enter picks the first), for the keyboard and for objects far apart.
- Topology: **the focus is in the URL** – a focused view can be shared and reloaded, and Back steps
  through what was looked at.

## 0.32.0 – 2026-12-11

Ergonomics, from a hands-on review of every screen:

- Topology: Enter or Space opens the focused node; streams no longer warn about messages without
  a consumer (they keep messages for readers to come); the legend lists only the edge kinds on the
  graph and folds into a button; "Exclusive queues" and a reset icon that reads as reset.
- The navigation explorer shows no count until the topology has loaded, instead of 0; names sort
  naturally (`q2` before `q10`) there and in the command palette.
- Connection and vhost switchers: the arrow keys open and move through them, the current item is
  marked, Escape returns to the switcher, and long lists get a filter.
- Overview: virtual host names open their topology; "1 channel".
- Messages: tabs keep their state when another tool is opened (the live tail still stops); the
  dead-letter history comes first in the viewer, with the `x-first-death-*` / `x-last-death-*`
  headers folded away; every queue that dead-letters into a DLQ is a replay button; the publisher
  no longer warns before anything is chosen.
- Shovels: a connection failure names the host it could not reach, in the list and the editor.
- Read-only connections and roles without message access get one line saying why instead of
  message tools that refuse.
- Monospace text without ligatures – `amqp:///` and `***` look as typed; destructive buttons meet
  4.5:1 contrast in the dark theme.

## 0.31.2 – 2026-12-11

- Dependencies: prettier 3.10.2, @tanstack/react-query 5.108.5, lucide-react 1.88.0,
  @vitejs/plugin-react 6.3.1, vite 8.4.1, undici 8.14.1; CI on actions/checkout 7,
  actions/setup-node 6 and pnpm/action-setup 6. Dependabot no longer proposes major updates of
  `@types/node`, which follow the oldest supported Node (22).
- Topology: the first view of a large graph (about 1 000 queues and more) showed an empty canvas –
  it was centred on the middle of the layout, which has no nodes. It now starts at the top-left,
  where the flow starts.

## 0.31.1 – 2026-12-04

- Desktop: a portable Windows build next to the installer
  (`rabbit-ui-<version>-win-x64-portable.exe`) – runs without installing and does not update
  itself. On macOS the release's `.zip` already is the app without an installer.

## 0.31.0 – 2026-12-04

- The explorer in the navigation rail opens an object on the graph instead of expanding it: one
  click shows its details and the hops around it. The palette and the explorer have a hops picker
  (1, 2 or 3, 2 by default, remembered).
- Fixed: opening an object of the `/` vhost from the palette or the explorer showed the whole
  graph without focus or details – the link's node id did not survive the router's decoding.
- Fixed: an object hidden by a view filter (an `amq.*` exchange, the default exchange) showed
  nothing when opened; it is now shown with its neighbours.

## 0.30.0 – 2026-12-04

- Message flow on the graph: edges that carry messages show them as dots moving at the rate
  they come – one dot per message up to about 8 a second, a steady stream above, faster as the
  rate grows; hovering an edge shows the rate (docs/topology.md#message-flow).

## 0.29.0 – 2026-12-04

- Queues and exchanges can be edited (_Edit queue_ / _Edit exchange_ in the side panel): type,
  durability, arguments and name. RabbitMQ cannot change them in place, so rabbit-ui declares
  the object again and carries over its bindings and – for a queue, through a temporary queue –
  its messages, over AMQP or by a shovel. The drawer lists the steps and what cannot be carried
  over, then shows their progress. Queues with consumers are refused: their unacknowledged
  messages would be lost (docs/editing.md).

## 0.28.1 – 2026-12-04

- Pages use up to 1920 px instead of 1360 px, so a Full HD screen is no longer half margins. The
  overview puts the nodes across the whole width (no more sideways scrolling) and virtual hosts,
  capabilities and broker side by side where they fit, in two or one columns where not; its
  totals wrap in even rows. The top bar's search box gives way instead of covering the
  connection and vhost switchers in narrow windows.
- Desktop on Linux: the window has the app's icon instead of a generic one on Wayland (KDE).

## 0.28.0 – 2026-12-04

- Bindings can be edited (_Edit binding_ in the binding's side panel): RabbitMQ cannot change a
  binding, so rabbit-ui adds the new one first and then removes the old one (docs/editing.md).
- Drawing bindings works again: the connection dots were clipped by the cards and a drag never
  started. The dots are larger, every card a binding may end on is outlined while dragging, and
  dropping anywhere on a card binds to it.
- The graph no longer shows half dots on the cards' edges when hovering outside edit mode.
- A selected or highlighted binding no longer crosses out its routing key, and clicking a label
  selects its edge.

## 0.27.0 – 2026-12-04

- Desktop: the window has no system title bar and, outside macOS, no menu – the app's top bar is
  the title bar, with window buttons in the theme's colours (on Linux drawn by the app, full
  size, as Electron's are a narrow fixed width there); the reload, zoom, full-screen and
  developer-tools shortcuts stay. The top bar has a search box in the
  middle, as in VS Code, which opens the command palette (in the browser too).

## 0.26.2 – 2026-12-04

- Desktop: the macOS installers build again without a signing certificate (the 0.26.1 release
  stopped there and published nothing); pull requests now take the release's signing path, so
  such a failure shows up before a tag.
- Topology loads on brokers without `rabbitmq_federation_management` again: the broker answers
  the vhost's federation links with 400 instead of 404 there, and the graph failed with
  _Bad request_.

## 0.26.1 – 2026-12-04

- Security: editing or testing a connection keeps its saved password or token only while the
  management and AMQP addresses stay the same; pointing them elsewhere asks for the secret again
  (before, a saved password went along to the new address).

## 0.26.0 – 2026-12-04

- Stats from a Prometheus server (#88): a connection can take the graph's counts and rates from a
  Prometheus server that already scrapes the cluster – picked by a label selector, with its own
  username and password or bearer token – instead of the nodes' endpoints. Rates come from
  `rate(…[1m])`, so they are there from the first reading; both the detailed and the per-object
  metric names work. `pnpm broker:up` now also starts a Prometheus server for development.

## 0.25.0 – 2026-12-04

- Command palette (#64): `Ctrl+K` (`Cmd+K` on macOS) or _Go to_ in the top bar searches the
  queues and exchanges of the vhost, the shovels, the sections, the other connections and vhosts,
  and switches theme or navigation – the topology opens focused on the chosen object, a shovel
  opens in its editor. Keyboard shortcuts are listed in `docs/navigation.md`.

## 0.24.0 – 2026-12-04

- Graph export (#62): the image button in the topology toolbar saves the graph as shown – filters,
  focus, grouping and clients included – as PNG or SVG, titled with connection, vhost and time.
  The SVG is real shapes and text in the current theme's colours, for docs and slides.

## 0.23.0 – 2026-12-04

- Clients on the graph (#61): the _Clients_ chip draws the applications connected to the vhost –
  one node per connection name – with consume edges from their queues (consumers, prefetch) and,
  where the broker keeps detailed rates, publish edges into their exchanges with the rate. The
  canvas says when publishers or other users' clients cannot be shown, and why.

## 0.22.0 – 2026-12-04

- Managed by Kubernetes (#60): with the Messaging Topology Operator, queues, exchanges, bindings,
  policies, shovels and federation upstreams declared by its resources are flagged on the graph
  and in the lists, the details panel and editors name the resource, and deleting one warns that
  the operator may put it back. The Helm chart grants read access to those resources.

## 0.21.0 – 2026-12-04

- Kubernetes discovery (#60): with the RabbitMQ Cluster Operator, every `RabbitmqCluster` in the
  chosen namespaces shows up as a connection with its default user – read-only unless an
  annotation says otherwise, refreshed every minute, not editable in the UI. The Helm chart's
  `kubernetesDiscovery` switch grants the service account the read access it needs, per
  namespace or cluster-wide. The Connections page says when discovery fails or leaves a cluster
  out.

## 0.20.1 – 2026-12-04

- Definitions export on RabbitMQ 4.2+: the broker leaves internal exchanges out of its export but
  keeps their bindings, so the file could not be imported again. rabbit-ui puts them back from the
  exchange list. The import preview no longer marks every exchange of such an export as a
  conflict (4.2+ also leaves out the `internal` field).

## 0.20.0 – 2026-12-04

- Compare on the graph (#59): both sides drawn as one topology – exchanges, queues, bindings,
  dead-letter and alternate-exchange edges and shovels – each marked _only in source_, _only in
  target_ or _changed_ in colour and in words, unchanged ones dimmed. Clicking one shows what
  differs on each side, including what a changed policy does to the queues it matches.

## 0.19.0 – 2026-12-04

- Compare page (part of #59): two vhosts, brokers or definitions files side by side – exchanges,
  queues, bindings, policies and parameters only in the source, only in the target, changed (with
  the differing fields) or the same, each with what aligning the target takes. Downloads the
  definitions file that aligns the target. Live sides need no admin role and no `administrator`
  tag; files stay in the browser. A file exported from RabbitMQ 4.2+, whose exchanges lack the
  `internal` field, compares equal to the live broker.

## 0.18.0 – 2026-12-04

- Federation on the graph (#58): each federation link of the vhost is an edge from its upstream
  exchange or queue – a remote node on the upstream broker – to the local one, coloured by the
  link's state, with the broker's error and a link to the Federation page in the side panel. A
  _Federation_ edge toggle, legend entry and explorer relations (_Federated from_ / _to_). Remote
  nodes take the colour of what reaches them, and the side panel names their broker.

## 0.17.0 – 2026-12-04

- Federation page (part of #58): upstreams and upstream sets with a form (the shovel editor's URI
  builder, masked passwords, the reserved `all` set and missing members explained), the policies
  that use each upstream and its links with their state, error and a restart button. Writes need
  the `operator` role and are audited.
- Integration test: wait for a restarted shovel before deleting it – 3.13 otherwise keeps a ghost
  status entry that broke the next run.

## 0.16.0 – 2026-12-04

- Prometheus as a stats source (#57): a connection's `prometheusUrls` (one `rabbitmq_prometheus`
  listener per node; `RABBIT_UI_PROMETHEUS_URLS` for the quick-start connection, a field in the
  connection form) feed the live graph's counts and rates – for brokers that do not collect
  management statistics. Rates need RabbitMQ 4.0; on 3.13 Prometheus gives counts only. The
  source indicator says where stats come from and why Prometheus failed when it does.
- Graph: a queue whose broker reports no counts shows "–" instead of "0 msgs, 0 consumers".

## 0.15.1 – 2026-12-04

- Integration tests: wait long enough for a retrying shovel's status on RabbitMQ 4.0, which
  lists such a shovel only while it tries to connect; `docs/compatibility.md` says how 4.0
  behaves.

## 0.15.0 – 2026-12-04

- Desktop installers (#56): a `v*` tag builds a universal macOS dmg, a Windows installer, a Linux
  AppImage and a .deb on GitHub's runners and attaches them to the GitHub release, with the
  changelog section as release notes. Signed when signing secrets are configured; the warnings
  of unsigned builds are documented.
- Desktop app: updates itself from GitHub releases (Windows, signed macOS builds, AppImage) –
  downloaded in the background, installed on quit; `RABBIT_UI_AUTO_UPDATE=false` turns it off.
- Desktop app: an app icon; CI starts the packaged Linux app in the end-to-end test as well.

## 0.14.0 – 2026-12-04

- Desktop app (#55): saved connections are encrypted with the operating system's keychain
  (Electron `safeStorage`: macOS Keychain, Windows DPAPI, GNOME Keyring or KWallet). A plain
  file is encrypted on the first start with a keychain; a file that cannot be decrypted is moved
  aside instead of overwritten. On Linux without a keyring the file stays plain (mode `0600`) and
  the Connections page says so.
- Connections: export and import (admins). The file carries no passwords, tokens, URL
  credentials or client certificates; existing ids and invalid entries are skipped and listed.
- Desktop app: quitting no longer hangs when the quit came from outside the app while the
  server was closing.

## 0.13.0 – 2026-12-03

- Desktop app (#54) in `apps/desktop`: Electron starts the rabbit-ui server inside the app on a
  random loopback port, and its window loads the same UI from `rabbit-ui://app`, adding a
  per-start token to every request – other programs on the machine get 401. The page has no
  Node.js, runs under a strict Content-Security-Policy and cannot navigate away; external links
  open in the system browser. Native menu, single instance, window size and position kept
  between runs. Runs from a checkout for now; installers follow in #56.
- Server: a new `desktop` auth mode, set by the app only.
- Server: shutting down ends open event streams (live topology, tail) instead of waiting for
  the browser to close them – an open tab no longer holds a `SIGTERM` until the pod is killed.
- UI: the theme script is a file, not inline, so a CSP can forbid inline scripts.

## 0.12.0 – 2026-12-03

- Topology explorer (#75): the navigation rail lists the current vhost's queues and exchanges with
  a filter. Expanding one shows its neighbourhood – bindings in and out with routing keys,
  alternate exchange, dead-letter exchange, the queues whose dead letters arrive there, shovels,
  policy and consumers – and every neighbour opens in turn. _Show on graph_ focuses the topology
  view on the object. Live from the same stream as the graph, keyboard-operable as a tree, and
  virtual, so a 1 000-object vhost stays fast.
- The graph and the explorer share one topology stream per connection and vhost.
- The navigation rail is 24 px wider.

## 0.11.0 – 2026-12-03

- Helm chart (#52) in `charts/rabbit-ui`: Deployment, Service, optional Ingress, NetworkPolicy and
  volume for the audit file; the config file comes from `values.config`, secrets are mounted as
  files or passed as environment variables. Non-root, read-only root filesystem, no service
  account token. Pull requests lint it and install it into kind; release tags publish it to
  `oci://ghcr.io/pantalejmon/charts`. Its version is the app's version.
- Configuration reference (#53): every key and environment variable with its default in
  `docs/configuration.md`, and recipes for a local run, Docker Compose, Kubernetes with OIDC and a
  read-only view for developers.

## 0.10.0 – 2026-12-03

- Container image (#51): multi-stage `Dockerfile` (Node 22 Alpine, non-root, about 50 MB on top
  of the base), published to `ghcr.io/pantalejmon/rabbit-ui` for amd64 and arm64 – `edge` from
  `main`, semver from `v*` tags – signed with cosign, with SBOM and provenance. Pull requests
  build it and check that it starts and refuses to run without authentication.
- `/healthz` and `/readyz` requests are no longer logged one by one.

## 0.9.0 – 2026-12-03

- Audit log (#50): every write is recorded with user, connection, vhost, action, target, result
  and duration – policies and shovels with the object before and after, passwords masked. One
  JSON line on stdout as before, optionally appended to `server.auditFile` (mode 0600), and the
  last 1000 on a new Audit log page for admins.
- Requests refused with 401 or 403 are no longer retried by the UI.

## 0.8.0 – 2026-12-03

- Roles (#49): viewer, operator, editor and admin, from an `access` section with rules by user,
  group (OIDC groups, static users' groups, RabbitMQ tags) and connection. The server refuses
  what a role does not allow (`403 access_denied`) before calling the broker; the UI disables it
  and says which role it needs. Without an `access` section nothing changes.

## 0.7.0 – 2026-12-03

- Sign-in with RabbitMQ credentials (`auth.mode: rabbitmq`): the broker checks the password and
  every request then runs with that user's tags and permissions. A user without a management tag
  is told so. `RABBIT_UI_AUTH_MODE` sets the mode from the environment.
- Every broker call now knows who made it: clients, capabilities, live topology and event
  watchers are kept per broker user, and the write audit line names the signed-in user.

## 0.6.0 – 2026-12-03

- Sign-in with OpenID Connect (`auth.mode: oidc`): authorization code flow with PKCE, a
  "Sign in with …" button, return to the page the user came from, optional `allowedGroups`.
  Tried against Dex.
- Signing out answers with the signed-out session, so the sign-in page keeps the provider's name.
- CI: time limits for jobs and for broker start-up; the seed script gives up on a request after
  10 s.

## 0.5.0 – 2026-12-03

- Authentication (M5, part 1): `auth.mode: basic` with users and scrypt password hashes from the
  config file, a sign-in page, sign-out, in-memory sessions with idle and absolute timeouts, an
  `HttpOnly`/`SameSite=Lax` cookie, CSRF tokens on every write and a limit on failed sign-ins.
  `rabbit-ui hash-password` prints a hash.
- **Breaking:** without authentication the server no longer starts on an address other than
  loopback (before, it only warned). Configure `auth`, or set `auth.allowRemote: true` when an
  authenticating proxy sits in front.
- `server.trustProxy` / `RABBIT_UI_TRUST_PROXY` for running behind a reverse proxy.

## 0.4.0 – 2026-12-03

- Messages, part 2 (M4 complete):
  - stream reader – read a stream from the first offset, the last chunk, an offset or a time,
    page by page, filtered by payload text or header; it changes nothing and works on read-only
    connections;
  - live tail – watch the messages an exchange routes through a temporary, capped, exclusive
    queue, at most 50 a second, with pause, clear and filter;
  - move – move a queue's messages to another queue or exchange with a shovel that deletes
    itself; on dead-letter queues, "replay to original" when the source is unambiguous.
- Shortcuts from the topology side panel to all message tools.
- The server runs AMQP integration tests too (`pnpm test:integration`).

## 0.3.0 – 2026-12-03

- Messages page (M4, part 1): publisher with typed headers, all basic properties, JSON / text /
  binary payloads, a routing preview and batches of up to 1 000 copies; templates with
  `{{uuid}}`, `{{now}}`, `{{seq}}` and custom variables, import / export; queue peek with the
  side effects spelled out per queue type and broker version, consume mode, payload views and the
  `x-death` history explained. Shortcuts from the topology side panel.
- CI also runs the integration tests against RabbitMQ 4.3.

## 0.2.0 – 2026-12-03

- Restructured every package into `modules/` (one per menu section) and `platform/`; ESLint now
  enforces braces, keeps `platform/` from importing modules and bans the `@rabbit-ui/core` root
  import.
- Redesigned UI: sidebar with broker sections, top bar with connection and vhost switchers,
  status bar with broker version and refresh interval, Inter / JetBrains Mono, restrained orange
  accent, environment band on staging and production, confirmation dialogs instead of browser
  prompts.
- Policy editor previews which objects a policy matches and which policy wins where it does not.
- Feature docs: `docs/topology.md`, `docs/shovels.md`, `docs/editing.md`.

## 0.1.0 – 2026-12-01

- M0 foundation: Management API client, capability detection, server, UI shell, dev brokers, CI.
- M1 topology graph: live node view with dead-letter and alternate-exchange edges, focus,
  grouping, routing simulator.
- M2 shovel manager: URI builder, editor, connectivity check, export / import, shovels on the
  graph.
- M3 topology editing: exchanges, queues, bindings, policies, definitions import with a diff.
