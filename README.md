# rabbit-ui

A readable, graph-first UI for RabbitMQ. See how exchanges and queues are actually wired – with the
dead-letter, alternate-exchange, shovel and federation edges the stock management UI never draws –
find what is piling up, and fix it: bindings, shovels, policies and messages, with every write
checked and logged. A web server for your laptop or Kubernetes, or a desktop app for macOS,
Windows and Linux.

![Walkthrough: from the overview to the topology graph, a queue selected with its route and live stats, the routing simulator tracing order.created, and the command palette jumping to payments.incoming](docs/images/flow.gif)

**Status:** every roadmap milestone (M0–M6) is in – graph, shovels, federation, editing, message
tools, sign-in and roles, Helm chart and desktop app. Installers are on the
[releases page](https://github.com/pantalejmon/rabbit-ui/releases); changes per version in
[CHANGELOG.md](CHANGELOG.md).

|                                                                                                                                            |                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| ![Overview: broker totals and a "Needs attention" list of a terminated shovel and queues without consumers](docs/images/overview-dark.png) | ![Routing simulator: where a message with routing key order.created goes, traced on the graph](docs/images/simulator-dark.png) |
| **Overview** – what needs attention, worst first, each a link to it                                                                        | **Routing simulator** – where a routing key would go, drawn on the graph                                                       |
| ![Dead-lettered message in the peek viewer: the x-death history first, then payload and properties](docs/images/dead-letter-dark.png)      | ![Command palette searching "pay" across queues and exchanges](docs/images/palette-dark.png)                                   |
| **Dead letters** – `x-death` explained, replay to where it came from                                                                       | **Command palette** – `Ctrl+K` to any queue, exchange, shovel or page                                                          |
| ![Topology graph in the light theme](docs/images/topology-light.png)                                                                       | ![Overview in the light theme](docs/images/overview-light.png)                                                                 |
| **Light theme** – every screen comes in both                                                                                               |                                                                                                                                |

## Why

`rabbitmqadmin` and the management UI can do everything, but neither shows you the topology.
rabbit-ui talks to the same [Management HTTP API](https://www.rabbitmq.com/docs/management#http-api)
and turns it into:

- **a node graph** of exchanges, queues and bindings – including dead-letter and
  alternate-exchange edges the stock UI never draws, live stats, focus mode, grouping and a
  **routing simulator** that shows where a routing key would go, saved as PNG or SVG
  for docs and incident reports
- **a shovel manager** with a URI builder that gets vhost encoding and TLS right, live pickers,
  connectivity checks that explain _why_ a shovel is down, restart / clone / export / import, and
  shovels drawn on the graph
- **federation** – upstreams and upstream sets with the same URI builder, the policies that use
  them and their links with state and restart, and federation links drawn on the graph
- **clients on the graph** – the applications connected to a vhost, grouped by connection name,
  with the queues they consume from and the exchanges they publish to

![Shovel editor: a terminated shovel names the host it cannot reach, and the connectivity check confirms it](docs/images/shovel-editor.png)

- **safe topology editing** – drag a wire from an exchange to a queue to bind (or pick the other
  end from the side panel), create exchanges
  and queues with type-aware argument forms, purge / delete with typed confirmation on
  production, a policy editor with a live "which objects does this match, and does it win"
  preview, and definitions import with a diff
- **compare** two vhosts, brokers or definitions files – as a list or drawn on the graph – and
  download the file that aligns the target
- **message tools** – publisher with templates and a routing preview, queue peek that spells out
  its side effects and explains `x-death`, a non-destructive stream reader, a rate-limited live tail
  of any exchange, and moving messages (DLQ replay) with a self-deleting shovel
- **a command palette** – `Ctrl+K` / `Cmd+K` jumps to any queue, exchange, shovel, page,
  connection or vhost by typing a few letters ([docs/navigation.md](docs/navigation.md))
- **needs attention** – the Overview lists queues piling up or down, terminated shovels and failing
  federation links, worst first
- **stats your way** – from the management API, the nodes' `rabbitmq_prometheus` endpoints, or a
  Prometheus server that already scrapes the cluster ([docs/topology.md](docs/topology.md#prometheus))

It runs as a small server you start locally or deploy to Kubernetes – where it can find every
cluster of the RabbitMQ Cluster Operator by itself and flag what the Topology Operator manages – or as a desktop app for
macOS, Windows and Linux – installers are on the
[releases page](https://github.com/pantalejmon/rabbit-ui/releases) ([docs/desktop.md](docs/desktop.md)).

## Quick start

With Docker – you sign in with a user of that broker (not `guest`, which RabbitMQ only accepts
from localhost):

```sh
docker run --rm -p 15680:15680 --add-host=host.docker.internal:host-gateway \
  -e RABBIT_UI_MANAGEMENT_URL=http://host.docker.internal:15672 \
  -e RABBIT_UI_AUTH_MODE=rabbitmq \
  ghcr.io/pantalejmon/rabbit-ui:edge
# → http://localhost:15680
```

More in [docs/configuration.md#docker](docs/configuration.md#docker); for Kubernetes there is a
Helm chart – [docs/kubernetes.md](docs/kubernetes.md). From a checkout, with
Node.js 22+ and pnpm:

```sh
pnpm install
pnpm build
RABBIT_UI_MANAGEMENT_URL=http://localhost:15672 \
RABBIT_UI_USERNAME=guest RABBIT_UI_PASSWORD=guest \
node apps/server/dist/main.js
# → http://127.0.0.1:15680
```

Or with a config file holding several brokers – see [docs/configuration.md](docs/configuration.md).

Without authentication the server listens on `127.0.0.1` only and refuses any other address.
To expose it, configure sign-in – see
[Authentication](docs/configuration.md#authentication).

## What works with which broker

rabbit-ui needs the `rabbitmq_management` plugin. Everything else is detected per connection –
plugins, user tags, disabled metrics – and features that cannot work are disabled with an
explanation instead of failing. See [docs/compatibility.md](docs/compatibility.md) for the
requirements and the **known limitations**.

CI runs the integration tests against RabbitMQ 3.13 and every 4.x line.

## Development

```sh
pnpm install
pnpm broker:up        # two RabbitMQ brokers with a fixture topology and Prometheus (Docker)
pnpm dev              # server on :15680 + Vite on http://localhost:5173
```

More in [CONTRIBUTING.md](CONTRIBUTING.md). How the features work: [topology](docs/topology.md),
[shovels](docs/shovels.md), [federation](docs/federation.md), [editing](docs/editing.md), [messages](docs/messages.md),
[navigation](docs/navigation.md), [desktop app](docs/desktop.md); changes per version in
[CHANGELOG.md](CHANGELOG.md).

| Package         | What                                                                |
| --------------- | ------------------------------------------------------------------- |
| `packages/core` | Typed Management API client, capability detection, shared types     |
| `packages/ui`   | React frontend                                                      |
| `apps/server`   | Fastify backend: serves the UI, holds connections, talks to brokers |
| `apps/desktop`  | Electron app: the same server and UI in a desktop window            |

## Roadmap

Tracked as [milestones](https://github.com/pantalejmon/rabbit-ui/milestones), all delivered:
M0 Foundation · M1 Topology viewer · M2 Shovel manager · M3 Topology editing · M4 Messages ·
M5 Web server & Kubernetes · M6 Desktop app. What comes next is in the
[issues](https://github.com/pantalejmon/rabbit-ui/issues).

## License

[MIT](LICENSE). The graph layout uses [elkjs](https://github.com/kieler/elkjs) (EPL-2.0) and
[React Flow](https://reactflow.dev) (MIT).
