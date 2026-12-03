# Topology graph

How the graph is built, how it stays live, how it is laid out and what the routing simulator
models. Limits and broker quirks are in [compatibility.md](compatibility.md#topology).

## Building the graph

`buildTopology` (`packages/core/src/topology/build.ts`) is a pure function from Management API
resources to `{ nodes, edges, warnings }`:

| Node / edge           | Comes from                                                                        |
| --------------------- | --------------------------------------------------------------------------------- |
| exchange              | `/api/exchanges/{vhost}` (only the columns the graph uses)                        |
| queue                 | `/api/queues/{vhost}` (type from `type`, else `x-queue-type`, else `classic`)     |
| binding               | `/api/bindings/{vhost}`; exchange → queue and exchange → exchange                 |
| dead-letter           | queue → exchange, from `x-dead-letter-exchange` or the `dead-letter-exchange` key |
| alternate             | exchange → exchange, from `alternate-exchange` (argument or policy)               |
| shovel                | source → destination, from shovel definitions and status of **every** vhost       |
| remote / missing node | a shovel end outside the vhost, or a DLX / AE that does not exist                 |

### Implicit edges and policy resolution

Dead-letter and alternate-exchange edges are what RabbitMQ applies without a binding, so they are
the ones the stock UI never shows. Each edge records its **origin** – `argument`, `policy` or
`operator-policy` – because they are changed in different places.

- **An argument wins over a policy** for both DLX and alternate exchange (RabbitMQ's rule).
- The policy that applies is the one the broker reports (`policy`, `operator_policy`,
  `effective_policy_definition`). Only when a field is absent (old versions, missing columns) is
  it resolved locally with `matchPolicy`: matching pattern and `apply-to`, highest priority wins,
  definitions are never merged.
- Operator policies cap user policies for numeric limits (the lower value wins,
  `mergePolicyDefinitions`).
- Two matching policies with the same priority produce an `ambiguous-policy` warning – RabbitMQ
  picks one of them unpredictably.
- A DLX or alternate exchange that does not exist becomes a _missing_ node with a
  `missing-target` warning: messages sent there are dropped.

Warnings are listed in the **Findings** panel; selecting one reveals the node.

### Shovel edges

`addShovels` (`topology/shovel-edges.ts`) adds every shovel whose source or destination is in the
vhost shown. Shovels are read for all vhosts, because a shovel defined in one vhost may read from
or write to another. The end outside the vhost is drawn as a _remote_ node with its host and
vhost. When the user may not read the definition, the endpoints come from the redacted status.

## Staying live

The server keeps **one poller per (connection, vhost)** (`TopologyHub` → `TopologyFeed`), however
many browsers watch it, and pushes to them over server-sent events
(`GET /api/connections/:id/topology/stream`):

- `topology` – the structure changed (compared by `structureKey`, which ignores stats);
- `stats` – only counts and rates changed; the UI updates a `StatsStore` without a re-layout.

Intervals: 5 s by default, never below 2 s (the client's `interval` is clamped). While the broker
fails, the feed backs off. A heartbeat every 15 s keeps proxies from closing the stream.

With `rabbitmq_event_exchange` and an AMQP URL on the connection, an `EventWatcher` subscribes to
`queue.#`, `exchange.#`, `binding.#`, `policy.#`, `parameter.#` and `vhost.#` on
`amq.rabbitmq.event` through a server-named, exclusive, auto-deleted queue. An event triggers a
structure refresh after 300 ms (bursts such as a definitions import coalesce). Bindings and
policies are still re-read every 60 s and after every reconnect, since events can be missed.
Shovel status changes emit no events and are polled on every tick.

In the browser one stream per (connection, vhost) is shared by the graph and the sidebar explorer
(`TopologyFeedProvider`). It is open while the topology page is shown or the explorer lists
something, and closed otherwise.

## Layout

ELK's layered algorithm, left to right, in a web worker (`canvas/layout.worker.ts`):

- **Never `considerModelOrder`** – on 1 050 nodes it took over two minutes.
- `NETWORK_SIMPLEX` node placement (straighter edges) up to 250 nodes, `BRANDES_KOEPF` above
  (`LARGE_GRAPH_NODES`; ~1 s instead of ~3.5 s on the 1 000-node test graph).
- `GREEDY` cycle breaking: dead-letter edges close cycles (queue → DLX → DLQ).
- Nodes the user dragged keep their position, stored per connection and vhost in
  `localStorage`. **Reset layout** in the toolbar forgets them.
- The view fits again when focus, search or grouping change the visible set.

### Reducing a large graph

- **Search** – plain text or `/regex/` on names; `/` focuses the field.
- **Focus** – 1–3 hops upstream, downstream or both around the selection.
- **Group** – nodes of one kind sharing a name prefix (up to the first `.`, `:`, `_`, `/` or
  `-`, at least three members) collapse into one node with summed stats; a group expands on
  click. Grouping is off while the simulator is open.
- **Filters** – edge kinds, the default exchange, `amq.*` and exclusive queues.

## Routing simulator

`simulateRoute` (`topology/routing.ts`) answers "where would this message go":

- `direct`, `fanout`, `topic` (`*` one word, `#` zero or more) and `headers` (`x-match` `all` /
  `any` and the `-with-x` variants) exchanges;
- exchange-to-exchange bindings, followed recursively;
- the alternate exchange when an exchange matched no binding;
- `CC` / `BCC` routing keys.

The matched path is highlighted on the graph. A delayed-message exchange routes like its
`x-delayed-type` (the delay itself is not shown). Other plugin exchange types (consistent hash,
random, custom) cannot be modelled: the step says so and lists their bindings as possible. Dead-lettering is not simulated –
it happens later, when a message is rejected or expires.

## Explorer

The navigation rail lists the current vhost's queues and exchanges under _Explore_, one line per
object (a queue with its message count, an exchange with its type), with a name filter. Both lists
start closed: an open list keeps the topology stream running on every page.

Expanding an object shows its neighbourhood, computed from the same topology as the graph
(`neighbours` in `packages/core/src/topology/neighbours.ts`):

| Group                    | What it lists                                                               |
| ------------------------ | --------------------------------------------------------------------------- |
| Bindings in / out        | Bindings with their routing key (`headers` for a headers binding)           |
| Alternate exchange (of)  | The exchange's alternate exchange, or the exchanges using it as one         |
| Dead-letters to          | A queue's dead-letter exchange with the dead-letter routing key             |
| Dead letters from        | Queues dead-lettering into an exchange                                      |
| Dead letters arrive from | Queues whose dead letters can reach this queue, and the exchange in between |
| Shovelled in from / to   | Shovels, with the shovel's name; remote ends show their host                |

_Dead letters arrive from_ follows a queue's dead-letter edge to its exchange and that exchange's
bindings to this queue. A direct or topic exchange is matched against the dead-letter routing key;
with the original key, a headers or a plugin exchange it counts as possible. Through the default
exchange a queue is reached only when the dead-letter routing key names it. The default exchange's
implicit bindings are left out, as on the graph.

The first line under an expanded object gives its type, policy and consumers and the _Show on
graph_ link, which opens the topology page with `?focus=<node id>`: the graph focuses on the
object and its direct neighbours and opens its details. A neighbour opens in turn in its own list.

The list is one virtual list of fixed-height lines: it draws only the lines in view (24 of 1 000
objects on a test vhost, with filtering and expanding in well under 0.1 s). It is a tree for
assistive technology: arrows move, Right or Enter expands, Left collapses or goes up, Enter on a
neighbour opens it and on the first line shows it on the graph, Home and End jump. On a collapsed
rail two buttons open the rail on either list.

## Code map

| Concern                     | Where                                                              |
| --------------------------- | ------------------------------------------------------------------ |
| Graph, policies, simulator  | `packages/core/src/topology/`, `packages/core/src/policies/`       |
| Pollers, events, SSE        | `apps/server/src/modules/topology/`                                |
| Page, toolbar, view state   | `packages/ui/src/modules/topology/`                                |
| Nodes, edges, layout worker | `…/topology/canvas/`                                               |
| Side panel                  | `…/topology/details/`                                              |
| Create, bind, delete        | `…/topology/editing/` – see [editing.md](editing.md)               |
| Live stats store, stream    | `…/topology/live/`                                                 |
| Simulator panel             | `…/topology/simulator/`                                            |
| Sidebar explorer            | `…/topology/explorer/`, `packages/core/src/topology/neighbours.ts` |
