# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.
Rules adapted from `pantalejmon/lista-zadan`, `pantalejmon/garden-planner` and `SlotAero/pds` – same habits,
TypeScript all the way down.

## Meta-rule: Challenge Bad Outcomes

If a user request, combined with the rules in this file, would lead to something clearly wrong, ugly, or
nonsensical — **push back**. Don't blindly follow rules when the result is obviously bad. Explain the conflict and
propose a better approach. The rules are guidelines, not dogma — when they'd produce bad code in a specific
situation, that's a bug in the rules, not a reason to write bad code.

## Quality Bar

General rules, independent of this project. They decide between two working solutions.

- **Readable beats clever.** Code is read far more often than written: obvious names, straight control flow,
  no tricks that need a comment to decode. If a reviewer has to ask "what does this do?", rewrite it.
- **Small, focused units.** A function does one thing; a file has one reason to change. Rough limits that should
  make you stop and split: functions over ~40 lines, React components over ~200 lines, files over ~300 lines.
- **Consistency over personal preference.** Follow the pattern already used in the codebase. Changing a
  convention means changing it everywhere in the same PR — half-converted is worse than either choice.
- **No dead code.** No commented-out code, no unused exports, no "just in case" parameters, no `TODO` without an
  issue number. Git remembers what was deleted.
- **No magic values.** Numbers and strings with meaning get a named constant, with the unit in the name
  (`CONNECT_TIMEOUT_MS`, `LARGE_GRAPH_NODES`).
- **Errors are handled where they can be handled, and surfaced where they cannot.** Never swallow an error
  silently; an empty `catch` needs a comment saying why ignoring is correct. The user sees what failed and what
  to do about it, not a stack trace or "something went wrong".
- **Validate at the boundary, trust inside.** Input from the network, files, the broker or the user is checked
  once where it enters; inner code relies on the types.
- **Tests prove behaviour, not lines.** Pure logic gets unit tests including edge cases (empty, one, many,
  invalid, boundary values). Every bug fix starts with a test that fails without it. Every security fix has a
  negative test. Tests read like a specification: the name says the rule.
- **Measure before optimising, but never ship the obviously quadratic.** Anything proportional to the number of
  queues, bindings or messages is checked against a large vhost (see the 1 000-node test in
  `docs/compatibility.md`).
- **Accessibility is part of done**: keyboard reachable, visible focus, labels on icon buttons, sufficient
  contrast, no information carried by colour alone.
- **Review your own diff before committing.** Read it as a stranger would: leftovers, debug output, unrelated
  changes, missing docs or tests. Leave the code you touched a little better than you found it — but keep
  unrelated refactors out of feature PRs.
- **Done means verified.** "It compiles" is not done. Run it, look at it, test the failure path. Say plainly what
  was and was not verified.

## Project Overview

**rabbit-ui** — a readable, graph-first UI for RabbitMQ: the topology as a live node graph (including the
dead-letter, alternate-exchange and shovel edges the stock UI never draws), a shovel manager, topology editing,
policies and definitions, later message tools. Open source (MIT), English UI.

It talks only to the **RabbitMQ Management HTTP API** (plus AMQP for live events and checks) and must work on
**every broker it can reach**: RabbitMQ 3.13 and every 4.x line are tested in CI. It runs as a local server
(`npx`-style), in Kubernetes, and later as an Electron app — always the same server + UI.

Roadmap and task tracking: GitHub milestones M0–M6 and their epics.

## Feature Documentation

Non-trivial behaviour is documented under `docs/`. **When you change how a feature works, update its doc in the
same commit** — the docs are the source of truth for the intent behind the code.

- `docs/compatibility.md` — requirements per feature (plugins, user tags) and **every known limitation**,
  including RabbitMQ behaviour found the hard way (401 for a missing tag, purge answering 406 to a JSON Accept,
  definitions import skipping conflicts silently, …). A feature that cannot work somewhere adds a line here.
- `docs/configuration.md` — config file, env vars, quick-start connection, authentication, access control (roles)
  and sessions.
- `docs/topology.md` — how the graph is built (implicit edges, policy resolution, shovel edges), how it stays
  live (one poller per connection + vhost, SSE, `rabbitmq_event_exchange`), layout and the routing simulator.
- `docs/shovels.md` — shovel form ⇄ parameter mapping, URI rules, masked passwords, the connectivity check.
- `docs/federation.md` — upstreams and sets ⇄ parameters, the reserved `all` set, policies and links, link restart.
- `docs/navigation.md` — command palette (groups, matching, module command sources) and keyboard shortcuts.
- `docs/editing.md` — write guard, confirmations, policies preview, definitions diff and import, topology compare.
- `docs/messages.md` — publisher, templates and placeholders, peek modes and their side effects, `x-death`,
  stream reader, live tail, move and replay.
- `docs/kubernetes.md` — Helm chart values, secrets, sessions with several replicas, network policy.
- `docs/desktop.md` — Electron app: installers, updates and signing, embedded server, `rabbit-ui://` scheme and
  per-start token, data directory, security model of the window.

## Build & Run Commands

pnpm workspaces — root `package.json` orchestrates `packages/*` and `apps/*`.

```bash
pnpm install
pnpm broker:up            # two RabbitMQ brokers with a fixture topology + Prometheus (Docker); RABBITMQ_IMAGE=… for others
pnpm dev                  # server :15680 (dev/rabbit-ui.config.yaml) + Vite :5173
pnpm lint                 # ESLint (also enforces module boundaries and braces)
pnpm typecheck            # tsc in every package
pnpm test                 # unit tests (Vitest)
pnpm test:integration     # against the running brokers – needed for anything touching broker communication
pnpm format:check         # Prettier – CI runs it; `pnpm format` fixes
pnpm build                # core → ui → server → desktop (the server serves packages/ui/dist)
pnpm --filter @rabbit-ui/desktop start      # the desktop app (fetches Electron on first use)
pnpm --filter @rabbit-ui/desktop test:e2e   # Playwright against the built app; `xvfb-run -a` without a display
pnpm --filter @rabbit-ui/desktop package    # installers of this platform (electron-builder) into apps/desktop/release
```

CI (`.github/workflows/ci.yml`) runs format, lint, build, typecheck, unit tests, the desktop app's end-to-end test
and the integration tests against RabbitMQ 3.13 and every 4.x line.
`.github/workflows/image.yml` builds the `Dockerfile` on pull requests and publishes it to GHCR from `main` and
`v*` tags (docs/configuration.md#docker). `.github/workflows/desktop-release.yml` builds the desktop installers on
macOS, Windows and Linux and attaches them to the GitHub release of a `v*` tag (docs/desktop.md#releasing).

## Tech Stack

- **Core** (`packages/core`): TypeScript, no runtime dependencies. Management API client, capability detection and
  all domain logic (topology, routing, shovels, policies, definitions, Prometheus metrics) as pure functions. Shared by server and UI.
- **Server** (`apps/server`): Node 22, Fastify 5, zod, undici (TLS), amqplib 2 (events, shovel checks), yaml.
- **UI** (`packages/ui`): React 19, Vite, TanStack Query, wouter, React Flow 13 (`@xyflow/react`) + ELK (in a web
  worker), lucide icons, plain CSS with design tokens.
- **Desktop** (`apps/desktop`): Electron, main process only (no preload) – embeds the server, serves the UI over
  its own scheme. Imports the server through its `exports` (`@rabbit-ui/server/app`, `/config`, `/config.dto`,
  `/version`, `/connection-store.dto`).
- **Tests**: Vitest everywhere; Playwright for screenshots and end-to-end checks.

## Source Tree Layout

Opening any `src/` must answer **what is this app about?** — the app's modules (mirroring the menu: Overview,
Topology, Messages, Shovels, Federation, Policies, Definitions, Connections, Audit log) and the platform that serves them.

```
packages/core/src/                  apps/server/src/                 packages/ui/src/
├── management/  client, errors,    ├── main.ts, app.ts               ├── main.tsx, App.tsx
│                resources, …       ├── modules/                      ├── modules/
├── capabilities/                   │   connections/ overview/        │   overview/ connections/
├── connections/                    │   topology/ shovels/ messages/  │   policies/ definitions/
├── topology/                       │   federation/ policies/         │   federation/
├── shovels/                        │   definitions/ audit/           │   shovels/   list/ editor/
├── federation/                     └── platform/                     │   topology/  canvas/ details/
├── policies/                           auth/ config/ http/           │              editing/ explorer/ live/ simulator/
├── definitions/                        write.guard, audit.log, …     │   messages/  publish/ peek/ stream/ tail/ move/ viewer/
├── messages/                           kubernetes/                   │   audit/
├── metrics/     prometheus                                           │
├── kubernetes/  rabbitmq-cluster (discovery)                         └── platform/
└── platform/    api-problem, access,                                     shell/ ui/ api/ auth/
                 auth-contract, audit-contract, form-issue                connections/ files/
                                                                          format/ storage/ styles/
apps/desktop/src/   main.ts, embedded.server, keychain.vault, app-protocol, main-window, menu, window-state, updates, …
```

- **Group by module, not by file kind.** A change to shovels belongs in one directory per package.
- **`platform/` is what every module uses** and what has no place in the menu (shell, UI kit, HTTP plumbing,
  config, connections registry).
- **Import across a module boundary via aliases** (UI: `@modules/*`, `@platform/*`); imports inside a module stay
  relative. Core is imported by its file path (`@rabbit-ui/core/topology/build.logic`) — there is no package root.
- **Enforced by ESLint, not by memory**: `platform/**` importing a module is a lint error in server and UI.
- **Subdirectories inside a module only when earned** (roughly 8+ files) — flat before that.

## Architecture

- **Every broker call goes through `@rabbit-ui/core/management/management.client`.** The UI never calls RabbitMQ; the server
  never builds Management API URLs by hand.
- **Core is pure.** Domain functions take API resources and return plain data — no I/O, no clock reads except
  where a timestamp is the output. That is what makes them testable with fixtures.
- **Server routes are thin.** A route parses input (zod), calls a service, maps the result. Logic — validation
  beyond shape, existence checks, password restoring, merging lists — lives in the module's service.
- **Every write goes through `WriteGuard.write`** (`platform/write.guard.ts`): read-only flags enforced
  server-side and one `audit` log line per write. A write path without it is a bug.
- **Secrets never reach the browser.** Connection summaries carry no passwords; shovel URIs are masked (`***`)
  and restored on save.
- **Assume nothing about the broker.** Fields depend on version, plugins, user tags and stats settings — keep
  them optional and degrade with an explanation (`capabilities`), never with a crash.

## Code Style & Design Rules

- **No `any`** — use `unknown` and narrow.
- **Always use braces**, even for one-line bodies (`curly: all` in ESLint).
- **No barrel files** (`index.ts` re-exports). Import from the file that defines the thing.
- **One class per file**, and nothing else exported beside it except constants it owns.
- **No unnecessary abstractions**: three similar lines beat a premature helper. No layers for their own sake.
- **Immutable where possible**: `readonly`, spread for plain data, return new objects.
- **Explicit null handling** with `??` and `?.`; early returns over deep nesting.
- **Names say what, comments say why.** A comment that restates the code is noise; a comment that records a broker
  quirk or a decision is gold — link `docs/` when the reason is long.
- **Named exports only** (React components included).
- **No single-letter names** – not in lambdas, loops, `catch` or destructuring either (`(entry) =>`, `index`,
  `error`). Generic type parameters get a `T` prefix and a meaning (`TResult`, `TItem`). The only exception is
  `_` for a deliberately unused parameter. Enforced by `id-length`.
- **Types where they help reading, inference where they would be noise.** Every exported function and method
  states its parameter and return types (`explicit-module-boundary-types`). Annotate a variable when inference is
  vague (`[]`, `null` at start, `JSON.parse`, `useState(null)`); never annotate literals or obvious expressions
  (`const count: number = items.length` is noise, `const mode: string = 'basic'` loses the literal type).
- **Exported types live in `*.dto.ts`**, never next to logic. A type used only inside its own file (component
  props, internal state) may stay there unexported.

### File names

A file is named after what it holds: `name.role.ts`, the name in kebab-case. Enforced by ESLint
(`local/file-name`).

- **A class file is the class name in kebab-case with its last word split off by a dot**: `ConnectionRegistry` →
  `connection.registry.ts`, `WriteGuard` → `write.guard.ts`, `BrokerClientFactory` → `broker-client.factory.ts`,
  `PolicyService` → `policy.service.ts`. A class that ends up as `*.manager.ts` or `*.helper.ts` does not yet
  know what it is.
- **Files without a class** take one of these roles:

  | Role            | Holds                                                             |
  | --------------- | ----------------------------------------------------------------- |
  | `.dto.ts`       | interfaces and types only – everything that crosses JSON included |
  | `.logic.ts`     | pure domain functions (topology build, routing, policy matching)  |
  | `.util.ts`      | generic helpers that know nothing of the domain (URLs, encoding)  |
  | `.constants.ts` | tables and constants without functions                            |
  | `.schema.ts`    | zod schemas (and the types inferred from them go to `.dto.ts`)    |
  | `.routes.ts`    | Fastify route registration – thin, calls a service                |
  | `.api.ts`       | the UI's HTTP client for one area                                 |
  | `.worker.ts`    | a web worker entry                                                |
  | `.test.ts`      | tests: named after the file or the feature they test              |
  | `.fixture.ts`   | test data shared by several tests                                 |

- **Exceptions that follow their ecosystem:** React components are `PascalCase.tsx`, hooks `useThing.ts`, entry
  points `main.ts(x)`, `app.ts` and `App.tsx`, tool config files (`vite.config.ts`).

### Classes or functions

Use the language's strengths, not a style for its own sake.

- **A class** when there is state or a resource with a lifecycle (connections, timers, caches), dependencies that
  would otherwise be passed into every function, or a multi-step procedure whose steps share context.
- **A function** for a stateless transformation. A class of static methods only is a namespace in disguise
  (`no-extraneous-class`). Route registration stays a function – it is Fastify's idiom, as hooks are React's.
- **Data stays plain.** What crosses HTTP, SSE or `postMessage` arrives as a plain object without methods, so
  topology nodes, API resources and contracts are interfaces in `*.dto.ts`, not classes.

### Frontend Code Style

- **No emoji in the UI — drawn icons only.** lucide icons (16 px in controls, stroke 1.75). Keyboard glyphs used
  as icons (✓ ✕ × → ▸ ★) count as emoji.
- **Colours, sizes and spacing come from tokens** (`platform/styles/tokens.css`). A hex value in a component or a
  module stylesheet does not follow the theme. Both themes (dark, light) are checked for every visual change.
- **Readability**: nothing under 11 px; secondary text keeps ≥ 4.5:1 contrast; tertiary text is for units and
  captions only. Sentence case everywhere — no uppercase letter-spaced labels, no decorative numbering.
- **Explain once, where it matters.** Inline help next to the field it explains; notices only for warnings,
  errors and states the user must know about. No page-wide "did you know" boxes.
- **Every overlay closes on Escape** and has a visible close button. Destructive actions confirm; on `prod`
  connections the user types the object name.
- **Per-viewer preferences** (theme, filters, layout) go to `localStorage` through `useLocalStorage`, which
  tolerates blocked storage.

## Security

rabbit-ui holds broker credentials and can delete queues. **Treat every change as security-relevant.**

- **The server enforces, the UI mirrors.** Read-only, validation and existence checks happen on the server even
  when the UI already prevents them.
- **Bound what a client controls**: body size, list sizes, string lengths, polling intervals (minimum enforced).
- **Responses carry only what the caller may see** — no passwords, tokens or stack traces. Upstream errors are
  mapped to `ApiProblem`.
- **Secrets never live in the repo.** Config supports `${ENV}` and `*File` secrets; UI-added connections are stored
  with mode `0600`.
- **Every `/api/` route needs a session** unless it is marked `config: { public: true }`; requests that are
  not GETs also need the CSRF token (`platform/auth/auth.routes.ts`). Without authentication the server refuses to
  listen anywhere but loopback.
- **Dependencies:** `pnpm audit --prod` when adding or bumping packages; don't add a dependency for what a few lines
  of code do.

## Change Verification Checklist

Before committing any change:

1. **Tests pass** — `pnpm test`; `pnpm test:integration` with `pnpm broker:up` when broker communication changed.
2. **Types and lint** — `pnpm typecheck && pnpm lint && pnpm format:check`.
3. **Cross-package callers** — grep for usages when changing anything in `packages/core`.
4. **Real broker** — new Management API usage is tried against `dev/` brokers (and on 3.13 when the endpoint is
   old or rare). Surprises go to `docs/compatibility.md`.
5. **Security** — who can call this, does it write, does it go through `WriteGuard`, can a secret leak?
6. **UI** — dark and light theme checked (Playwright screenshot), keyboard and Escape work, no glyph icons.
7. **Docs** — the feature doc and `docs/compatibility.md` still tell the truth.

## Git Workflow

- **Every change bumps the app version** — one version for the whole app, in `apps/server/package.json` (it is what
  `rabbit-ui --version` prints and what the UI shows from `/api/meta`; other packages stay `0.0.0`).
  **patch** for fixes, refactors, docs, layout tweaks, dependency bumps; **minor** for a new capability (a milestone
  usually); **major** only for a deliberate break. In doubt, take the bigger one. Add a line to `CHANGELOG.md`.
  The Helm chart carries the same version: `version` and `appVersion` in `charts/rabbit-ui/Chart.yaml` (CI checks).
- **PR description follows `.github/pull_request_template.md`** — what and why, how it was tested, limitations.
  Issues are closed with one `Closes #n` line each (a comma list closes only the first).
- **Claude merges its own PRs into `main`** once CI is green — standing instruction from the repo owner
  (2026-12-01, "merguj i rób dalej"). Never merge with red CI, never force-push `main`.
- **Branches**: work happens on the session's development branch; after a merge it is fast-forwarded to `main`.
- **Pure renames and moves get their own commit**, listed in `.git-blame-ignore-revs`, so `git blame` keeps
  pointing at the commit that wrote the line (`git config blame.ignoreRevsFile .git-blame-ignore-revs`).
