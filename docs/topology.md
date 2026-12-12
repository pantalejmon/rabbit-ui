# Topology graph

How the graph is built, how it stays live, how it is laid out and what the routing simulator
models. Limits and broker quirks are in [compatibility.md](compatibility.md#topology).

## Building the graph

`buildTopology` (`packages/core/src/topology/build.logic.ts`) is a pure function from Management API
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

- For the length limit, **the lower of argument and policy wins** (`x-max-length` against
  `max-length`, `queueLengthLimit` in `…/topology/queue-limits.logic.ts`). The queue's side panel shows
  ready messages against it as a meter (amber from 70 %, red from 90 %) and names where the limit
  comes from. Byte limits have no meter: the queue list carries no byte counts per tick.

Warnings are listed in the **Findings** panel; selecting one reveals the node.

The side panel of a queue reads top to bottom as live figures, message actions, incoming and
outgoing edges, focus, properties and policy, consumers, and last the edit actions. Sparklines
start at zero and print the range under the chart; a flat series draws a line, not a full area.

### Shovel edges

`addShovels` (`topology/shovel-edges.logic.ts`) adds every shovel whose source or destination is in the
vhost shown. Shovels are read for all vhosts, because a shovel defined in one vhost may read from
or write to another. The end outside the vhost is drawn as a _remote_ node with its host and
vhost. When the user may not read the definition, the endpoints come from the redacted status.

### Federation edges

`addFederationLinks` (`topology/federation-edges.logic.ts`) draws every federation link of the vhost
shown (`GET /api/federation-links/{vhost}`, polled every tick like shovel status) as an edge from
the upstream's exchange or queue to the local one it federates into. The upstream object is a
_remote_ node placed by the link's URI, which the broker returns without credentials; an upstream
pointing back into the same vhost links two local nodes. The edge carries the upstream name, the
link state and the broker's error; failing links are red, starting ones amber.

Only links are drawn, so federation a policy has not started (or a user without the `monitoring`
tag) shows no edge. Remote nodes take the colour of what reaches them: shovels, federation, or
neutral grey when both do. See [federation.md](federation.md).

## Clients

The **Clients** chip adds the applications connected to the vhost (`topology/clients.logic.ts`, served
by `GET /api/connections/:id/topology/clients`). The layer is read on demand and refreshed at the
page's refresh interval, not through the live feed: clients come and go without topology events.

- **One node per client, not per connection.** Connections are grouped by the
  `connection_name` the client sets (most AMQP libraries take it as an option); a connection
  without one becomes "_user_ from _host_", and the details panel suggests setting a name.
  Direct connections – shovels and federation links running inside the broker – are left out;
  they have their own edges. A shovel or federation link connecting _from another broker_ is a
  network client like any other.
- **Consumes** (queue → client): `GET /api/consumers/{vhost}`, mapped to the client through the
  channel's connection name. The edge shows the number of consumers; its details add the
  prefetch – added up per client and queue, _unlimited_ as soon as one consumer has no limit.
- **Publishes** (client → exchange): only the broker knows which exchange a channel publishes
  to, and only with `management.rates_mode = detailed` (`publishes` in `GET /api/channels/{name}`).
  rabbit-ui lists the vhost's channels, keeps those that ever published and reads the busiest
  `MAX_PUBLISHER_CHANNELS` (100) of them per refresh – one request each. Without detailed rates the
  canvas says why there are no publish edges, and how many channels were left unread otherwise.
- Without the `monitoring` tag the broker lists only the user's own connections; the canvas
  says so.
- Edges are drawn only to objects in the graph: a client's other vhosts are not shown.
- With no client connected the canvas says so, rather than leaving the chip looking broken.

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
Shovel status changes emit no events and are polled on every tick. Between structure refreshes a
tick reads queues with the stats columns only – counts, rates, state, node – and lays them over
the last full read by name (`mergeQueueStats`): on 5 000 queues 0.6 MB instead of 1.8 MB from the
broker per tick. A queue that appears or disappears in between waits for the structure refresh its
event triggers.

A `stats` event carries **only the nodes whose figures changed** since the last event
(`changedStats`); the browser keeps the others (`StatsStore.merge`) and still records a sample for
every node, so the sparklines advance once per tick. A `topology` event carries all stats, so a
browser that joins late starts complete. On the idle 5 000-queue test vhost a tick went from 583 KB
to under 1 KB.

In the browser one stream per (connection, vhost) is shared by the graph and the sidebar explorer
(`TopologyFeedProvider`). It is open while the topology page is shown or the explorer lists
something, and closed otherwise.

### Message flow

Edges that carry messages show them as dots moving towards the target (`canvas/flow.logic.ts`,
`FlowDots`), when the broker reports rates (message rates enabled, or a Prometheus source):

- **How often** – a dot arrives as often as messages do, up to about 8 a second: at 0.2/s one
  every 5 s, at 2/s two a second. Above that the dots form a steady stream (at most 16 on an
  edge, never closer than 0.12 s) and one stands for several messages.
- **How fast** – a dot takes 2.2 s at 1 message/s, 0.7 s less per tenfold rate, between 0.8 and
  3 s. Rates are rounded to quarter decades, so the stats arriving every few seconds do not make
  the dots jump. Hovering an edge shows the rate.
- **Which rate** – brokers count per exchange and per queue, not per binding, so a binding gets at
  most what its exchange routes out and its destination takes in (`min` of the two). A running
  shovel moves what it takes from its queue; client edges use the publish and deliver rates.
  Dead-letter and alternate-exchange edges have no rate.
- With reduced motion (system setting) the edge gets a still dotted line instead.

## Prometheus

Counts and rates normally come from the management API's statistics. Newer RabbitMQ versions
deprecate that collection, and a broker may switch it off
(`management_agent.disable_metrics_collector = true`): `/api/queues` then has no message counts,
consumers or rates. A connection with **Prometheus URLs** (`prometheusUrls`, see
[configuration.md](configuration.md#connections)) takes them from the `rabbitmq_prometheus`
plugin instead.

- **One URL per cluster node**, usually port 15692 – the plugin reports the queues of its own
  node only. Counters of the same object from several nodes are added; for counts, the larger
  value wins.
- The feed reads `/metrics/detailed?vhost=…` with the families `queue_coarse_metrics`,
  `queue_metrics`, `queue_delivery_metrics`, `exchange_metrics` and `queue_exchange_metrics` on
  every tick (`PrometheusStats`, next to the feed), with the connection's TLS settings and **no
  credentials**: the plugin has none by default, and the broker's password must not travel to a
  URL it was not given for. Answers over 64 MB are refused.
- **Rates are counter increases between two readings**, per second. The first reading has
  counts only; an object without an earlier reading has rate 0, and a counter that went down
  (a restarted node, a re-declared queue) counts from 0 again.

| Graph field            | Prometheus metric (`rabbitmq_detailed_…`)                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------- |
| Queue messages, ready… | `queue_messages`, `queue_messages_ready`, `queue_messages_unacked`, `queue_consumers`                 |
| Queue publish in       | sum of `queue_exchange_messages_published_total` over the exchanges routing to it                     |
| Queue deliver          | `queue_messages_delivered_total` + `_delivered_ack_total` + `queue_get_total` + `queue_get_ack_total` |
| Queue ack, redeliver   | `queue_messages_acked_total`, `queue_messages_redelivered_total`                                      |
| Exchange publish in    | `exchange_messages_published_total`                                                                   |
| Exchange publish out   | sum of `queue_exchange_messages_published_total` of the exchange                                      |

- **The traffic families exist from RabbitMQ 4.0.** Older brokers answer them with nothing, and
  missing data cannot tell an old broker from an idle one, so the feed reads the node version
  from `rabbitmq_build_info`. Before 4.0 Prometheus gives counts only; the rates stay those of the
  management API, if it collects them.
- **When an endpoint cannot be read** – down, a wrong URL, a timeout – the whole reading is
  dropped (part of a cluster's traffic would look like all of it) and the graph shows the
  management stats meanwhile. The source indicator says so and why; the next good reading starts
  the rates over.
- The `source` event tells the browser where counts (`stats`) and rates (`rates`) come from and
  why Prometheus failed (`statsProblem`); the graph shows rates when either source has them.
- Prometheus feeds the live graph only. The one-shot `GET …/topology`, the Overview page and the
  queue details still read the management API.

## Prometheus server

Many installations already scrape `rabbitmq_prometheus` into a Prometheus server, and some do not
let anything else reach the broker nodes. A connection with a **Prometheus server**
(`prometheusServer`, see [configuration.md](configuration.md#connections)) reads the same metrics
from there with PromQL (`PromqlStats`, next to the feed) – instead of the nodes' endpoints; a
connection has one or the other.

- **Which series.** The `selector` – label matchers without braces, e.g.
  `rabbitmq_cluster="prod-eu"` or `job="rabbitmq-prod"` – picks the cluster; every query adds it
  and `vhost="…"`. It must match the queue and exchange series _and_ `rabbitmq_build_info`, so
  use a label every target of the cluster has (one set in the scrape config or by relabelling).
  `rabbitmq_cluster` on `rabbitmq_identity_info` alone is not enough. Anything but label matchers
  is refused, so nothing else gets into a query. Empty: every RabbitMQ series on the server.
- **Both name styles.** A server may have scraped `/metrics/detailed` (`rabbitmq_detailed_…`) or
  `/metrics/per-object` (`rabbitmq_…`, also `/metrics` with per-object metrics on). Both are asked
  for; when the server has both, the detailed ones are used and the others ignored, so nothing is
  counted twice.
- **Three queries per tick**, POSTed to `/api/v1/query`: counts (`max by (__name__, queue)`), the
  RabbitMQ versions (`count by (rabbitmq_version) (rabbitmq_build_info{…})`) and every rate in
  one query – `sum by (queue)` or `by (exchange)` of `rate(…[1m])`, one term per counter (two
  counters of one queue would collide once `rate()` drops their names), labelled
  `rabbit_ui_rate` and added up here. The graph fields are those of the table above.
- **Rates from the first reading**: `rate()` looks at the last minute, so there is no waiting for
  a second tick. It needs two scrapes within that minute – a scrape interval of 30 s or less – and
  it does not count what an object received before its first scrape.
- **Traffic needs RabbitMQ 4.0 on every node**, read from `rabbitmq_build_info` as with the nodes'
  endpoints. No `rabbitmq_build_info` under the selector means counts only.
- **Credentials** are the server's own – none, username and password, or a bearer token, with
  `passwordFile` / `tokenFile` like the connection's. The broker's credentials and TLS settings are
  never sent there: the server is another service. Its certificate is checked against the system's
  trusted CAs (add a private CA with `NODE_EXTRA_CA_CERTS`). An edit that leaves the password or
  token empty keeps the saved one – unless the server's address changed: then it must be entered
  again, so a saved secret never goes to a new host.
- **When a query fails** – unreachable, 401, a query the server refuses – the graph shows the
  management stats and the source indicator says why, as for the nodes' endpoints. Thanos, Mimir
  and VictoriaMetrics answer the same API.

## Layout

ELK's layered algorithm, left to right, in a web worker (`canvas/layout.worker.ts`):

- **Never `considerModelOrder`** – on 1 050 nodes it took over two minutes.
- `NETWORK_SIMPLEX` node placement (straighter edges) up to 250 nodes, `BRANDES_KOEPF` above
  (`LARGE_GRAPH_NODES`; ~1 s instead of ~3.5 s on the 1 000-node test graph).
- `GREEDY` cycle breaking: dead-letter edges close cycles (queue → DLX → DLQ).
- **The default exchange's implicit bindings are drawn but not laid out** (`canvas/layout-input.logic.ts`):
  one edge per queue into a single node made ELK run for over five minutes on 1 000 queues
  instead of ~2.5 s. The default exchange is then placed as a component of its own.
- **One layout at a time, newest waiting** (`canvas/latest-only.queue.ts`): a structure that changes
  while a layout runs queues its own, and a newer change replaces a waiting one instead of adding
  to the line. A running layout is never interrupted, so a graph whose structure keeps changing
  still gets laid out.
- **Large graphs start grouped by name prefix**: above 1 500 objects (`LARGE_GRAPH_GROUPING_NODES`)
  _Group_ is on until the viewer chooses, and a notice says so with _Show all objects_. On the
  5 000-queue test vhost the first frame comes after ~2 s instead of ~22 s, almost all of which
  was layout; the whole graph would be 93 000 × 135 000 px.
- Nodes the user dragged keep their position, stored per connection and vhost in
  `localStorage`. **Reset layout** in the toolbar forgets them; for 8 seconds a banner offers
  _Undo_, which puts them back.
- The view fits again when focus, search or grouping change the visible set, and when the clients
  layer has loaded.
- **The first view of a graph too big to read whole** (it would need less than 15 % zoom) starts
  where the flow starts – the node nearest the top-left corner and what fits around it at 15 % –
  rather than at the middle of the layout, which on a large graph is mostly empty space
  (`canvas/fit-targets.logic.ts`). _Fit view_ still shows the whole graph.
- **The gap between layers follows the widest edge label** (`layerSpacing`, 110–150 px): a label
  sits halfway between its cards, and a wider one was cut off under the next card. Above 150 px
  the fitted zoom of a small vhost would drop below 60 %, where labels hide, so a longer label ends
  in an ellipsis to fit its gap (`--edge-label-max`), with the full text as its tooltip.
- Every fit keeps room for the overlays – the zoom controls on the left, the legend at the bottom –
  so they do not cover the first nodes.

### Reducing a large graph

- **Search** – plain text or `/regex/` on names; `/` focuses the field.
- **Focus** – 1–3 hops upstream, downstream or both around the selection.
- **Group** – nodes of one kind sharing a name prefix (up to the first `.`, `:`, `_`, `/` or
  `-`, at least three members) collapse into one node with summed stats; a group expands on
  click. Grouping is off while the simulator is open.
- **Filters** – edge kinds, the default exchange, `amq.*` and exclusive queues.

### Image export

The image button in the toolbar saves the graph **as it is shown** – filters, search, focus,
grouping, the clients layer and dragged positions included – with the connection, vhost and time
as a title. The image is drawn from the model, not captured from the screen (`topology/export/`):

- `buildScene` turns the laid-out nodes and edges into positioned boxes, curves and text, with the
  same bezier curves as the canvas. Colours come from the theme in use: tokens from the root
  element, edge strokes from a hidden path carrying the edge's classes, so `topology.css` stays the
  one place edges are styled. Node stats are those of the moment of export.
- **SVG** – real shapes and text, every colour resolved, nothing external. It opens in browsers,
  Inkscape, Figma and slide tools; the viewer's fonts are used when Inter and JetBrains Mono are
  not installed.
- **PNG** – drawn on a canvas with the page's fonts, at twice the size; graphs too large for a
  browser canvas (16 384 px a side, 16 M pixels) are drawn smaller – export SVG for those.
- Labels are always drawn (the canvas hides them when zoomed out) and sit above nodes, as on the
  canvas – where they overlap there, they overlap in the image.

## Routing simulator

`simulateRoute` (`topology/routing.logic.ts`) answers "where would this message go":

- `direct`, `fanout`, `topic` (`*` one word, `#` zero or more) and `headers` (`x-match` `all` /
  `any` and the `-with-x` variants) exchanges;
- exchange-to-exchange bindings, followed recursively;
- the alternate exchange when an exchange matched no binding;
- `CC` / `BCC` routing keys.

The matched path is highlighted on the graph, and the trace lists under each exchange the bindings
it matched – the key it was bound with (or "fanout, any key", "header match") and where it leads.
A delayed-message exchange routes like its
`x-delayed-type` (the delay itself is not shown). Other plugin exchange types (consistent hash,
random, custom) cannot be modelled: the step says so and lists their bindings as possible. Dead-lettering is not simulated –
it happens later, when a message is rejected or expires.

## Explorer

The navigation rail lists the current vhost's queues and exchanges under _Explore_, one line per
object (a queue with its message count, an exchange with its type), with a name filter. Both lists
start closed: an open list keeps the topology stream running on every page.

Clicking an object – or Enter on it – opens it on the topology page as the command palette does
([navigation.md](navigation.md#command-palette)): details open, the graph focused on the hops
around it, shown even when a view filter hides it. The number of hops is picked next to the filter
(1, 2 or 3; the same choice as in the palette). An earlier version expanded each object into its
neighbourhood in the list; the graph shows the same, readably.

The list is one virtual list of fixed-height lines: it draws only the lines in view (1 000-object
vhosts stay fast). It is a two-level tree for assistive technology: arrows move, Right opens a
section, Left closes it or goes from an object to its section, Enter opens, Home and End jump. On
a collapsed rail two buttons open the rail on either list.

## Code map

| Concern                     | Where                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| Graph, policies, simulator  | `packages/core/src/topology/`, `packages/core/src/policies/`                             |
| Shovel and federation edges | `…/topology/shovel-edges.logic.ts`, `federation-edges.logic.ts`, `remote-nodes.logic.ts` |
| Clients layer               | `…/topology/clients.logic.ts`, `apps/server/…/topology/client-layer.source.ts`           |
| Pollers, events, SSE        | `apps/server/src/modules/topology/`                                                      |
| Prometheus reading          | `packages/core/src/metrics/`, `…/topology/prometheus.stats.ts`                           |
| Prometheus server (PromQL)  | `…/metrics/promql-*.ts`, `…/topology/promql.stats.ts`                                    |
| Page, toolbar, view state   | `packages/ui/src/modules/topology/`                                                      |
| Nodes, edges, layout worker | `…/topology/canvas/`                                                                     |
| Side panel                  | `…/topology/details/`                                                                    |
| Create, bind, delete        | `…/topology/editing/` – see [editing.md](editing.md)                                     |
| Live stats store, stream    | `…/topology/live/`                                                                       |
| Simulator panel             | `…/topology/simulator/`                                                                  |
| Image export                | `…/topology/export/`                                                                     |
| Sidebar explorer            | `…/topology/explorer/`, `…/topology/useFocusParam.ts`                                    |
