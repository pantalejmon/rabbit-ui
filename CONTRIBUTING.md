# Contributing

Thanks for helping! Issues labelled
[`good first issue`](https://github.com/pantalejmon/rabbit-ui/labels/good%20first%20issue) are a
good start.

## Setup

- Node.js 22+ (`.nvmrc`), pnpm 10 (`corepack enable`)
- Docker for the local brokers

```sh
pnpm install
pnpm broker:up   # rabbit-a :15672 (admin/admin, viewer/viewer, dev/dev), rabbit-b :15673
pnpm dev         # http://localhost:5173
```

`dev/rabbit-ui.config.yaml` connects to both brokers with users of different tags, so you can see
how the UI degrades for a `monitoring` or `management` user. Test another RabbitMQ version with
`RABBITMQ_IMAGE=rabbitmq:3.13-management pnpm broker:up` (run `pnpm broker:down` first).

## Checks

```sh
pnpm lint && pnpm typecheck && pnpm test   # unit tests, no broker needed
pnpm test:integration                      # needs `pnpm broker:up`
pnpm format                                # prettier
```

## Guidelines

- **Every broker call goes through `packages/core`.** Do not call the Management API from the UI
  or ad hoc from the server.
- **Assume nothing about the broker.** Fields depend on version, plugins, user tags and stats
  settings – keep them optional and degrade gracefully.
- **Name the limitation.** If a feature cannot work in some setup, say so in the UI and add a line
  to [docs/compatibility.md](docs/compatibility.md).
- **Never log or return secrets.** Connection summaries sent to the UI must not contain passwords
  or tokens.
- UI: use the tokens in `packages/ui/src/styles/tokens.css`; check both themes.
- Conventional-ish commit messages (`core: …`, `ui: …`, `server: …`) are appreciated.
