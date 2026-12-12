# Compatibility & known limitations

A living document. Every feature that only works in some setups adds a line here, and the UI
explains the same thing where the feature is disabled.

## Requirements

| Needed for                    | Requirement                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------- |
| Everything                    | `rabbitmq_management` plugin, HTTP(S) access from the rabbit-ui server            |
| Shovel status                 | `rabbitmq_shovel_management` + user tag `monitoring`                              |
| Creating / editing shovels    | `rabbitmq_shovel` + user tag `policymaker`                                        |
| Federation links              | `rabbitmq_federation_management` + user tag `monitoring`                          |
| Federation upstreams and sets | `rabbitmq_federation` + user tag `policymaker`                                    |
| Live topology events (M1)     | `rabbitmq_event_exchange` + an AMQP URL on the connection                         |
| Node health                   | user tag `monitoring`                                                             |
| Policies & runtime parameters | user tag `policymaker`                                                            |
| Definitions export / import   | user tag `administrator`                                                          |
| Comparing topology            | `management`; runtime parameters need `policymaker`                               |
| Publishing messages           | `write` permission on the exchange                                                |
| Peeking / consuming messages  | `read` permission on the queue; a writable rabbit-ui connection                   |
| Reading streams               | AMQP URL on the connection + `read` permission on the stream                      |
| Live tail                     | AMQP URL + `read` on the exchange, `configure`/`write` on `amq.gen-.*`            |
| Moving messages               | `rabbitmq_shovel` + user tag `policymaker`; a writable connection                 |
| Kubernetes discovery          | RabbitMQ Cluster Operator; `get`/`list` on `rabbitmqclusters`, `get` on secrets   |
| Managed-by-Kubernetes marks   | Kubernetes discovery + Messaging Topology Operator; `get`/`list` on its resources |
| Clients on the graph          | user tag `monitoring` to see other users' clients                                 |
| Publish edges of clients      | `management.rates_mode = detailed` in the broker's configuration                  |

User tags follow RabbitMQ's hierarchy: `administrator` ⊃ `monitoring`, `policymaker` ⊃
`management`. rabbit-ui detects tags, plugins and metric settings per connection; open
**Connections → Test connection** or the Overview page to see what a user can do.

### Versions

CI runs the integration tests against **RabbitMQ 3.13 and every 4.x line**. Older 3.x releases
probably work for read-only features (the Management API is stable) but are best effort.

## Known limitations

### Broker API behaviour

- **A missing user tag returns HTTP 401, not 403.** rabbit-ui distinguishes a bad password from a
  missing permission by the broker's reason text (`Not monitor user`, `User not authorised to
access object`).
- **A plugin endpoint that does not exist answers 400 with an empty body, not 404**, when the
  path has a vhost segment (`/api/federation-links/%2F` without `rabbitmq_federation_management`;
  3.12, 3.13 and 4.1 alike – the unscoped `/api/federation-links` answers 404). The client maps
  that answer to _not found_ for federation links, so the graph loads without the plugin.
- **`DELETE /api/queues/…?if-empty=true` is no guard against losing messages.** A classic queue
  is deleted although a consumer holds unacknowledged messages (they are lost); a quorum queue
  refuses `if-empty` altogether (400, "not supported"). Checked on 3.13.7. Queue edits therefore
  refuse queues with consumers ([editing.md](editing.md#editing-queues-and-exchanges)).
- **Right after a broker starts**, `/api/nodes` does not report enabled plugins for a few seconds.
  Capabilities then show as _unknown_; refresh once the broker is fully up.
- **Shovels that are still connecting may be missing from the shovel status list** for several
  seconds (observed on 3.13). On 4.0 a shovel that cannot connect is listed (`starting`) only
  while it tries and disappears between tries – about every other 5 seconds, and for up to 15
  seconds after it is created. The shovel manager therefore combines definitions with status.
- **Operator policies are not part of boot-time definitions import**, and whether they are applied
  depends on broker settings – the effective policy shown by the API may not include them.

### Metrics

- Message rates come from the management statistics. Newer RabbitMQ versions deprecate this
  collection and it may be disabled (`disable_stats`, or
  `management_agent.disable_metrics_collector`, which also removes message counts and consumers
  from `/api/queues`). Without them the graph shows no rates unless the connection has
  **Prometheus URLs** or a **Prometheus server** ([topology.md](topology.md#prometheus)).
- **Prometheus needs `rabbitmq_prometheus` and RabbitMQ 3.10+** (`/metrics/detailed`). Its
  per-object metrics are node-local – give one URL per cluster node. Publish and delivery
  counters exist there **from 4.0 only**: on 3.13 the endpoint answers those families with
  nothing (verified on 3.13.7), so Prometheus gives counts but no rates. 4.0.0 repeats the
  `vhost` label in `queue_exchange` metrics, which is harmless.
- rabbit-ui sends no credentials to the Prometheus endpoint. An endpoint behind authentication
  cannot be used; one with credentials in the URL is refused.
- Prometheus feeds the live graph only; the Overview page, queue details and the one-shot
  topology request still need the management statistics.
- **A Prometheus server** ([topology.md](topology.md#prometheus-server)) needs a scrape interval
  of 30 s or less for rates (`rate(…[1m])` needs two samples), and a label on every target of the
  cluster for the selector – `rabbitmq_cluster` exists only on `rabbitmq_identity_info` unless the
  scrape config sets it. Rates miss what an object received before its first scrape. It is
  checked against Prometheus 3.5 with both the detailed and the per-object endpoint scraped
  (`dev/prometheus/`).
- Message counts and rates are always polled – RabbitMQ has no push mechanism for them. The
  rabbit-ui server polls once per connection regardless of how many browsers are open (M1).
- Live topology updates use `rabbitmq_event_exchange` when available; otherwise polling. Events
  need an **AMQP URL** on the connection, and the user needs read access to `amq.rabbitmq.event` in
  the URL's vhost (where the plugin publishes, by default `/`). With events, bindings and policies
  are still re-read every 60 s as a safety net, and after every reconnect.

### Messages

- **Peeking is not read-only.** The management API reads with `basic.get` and puts messages back:
  they are marked `redelivered` and their order can change. rabbit-ui therefore treats peeking as
  a write – it is refused on read-only connections and logged as an `audit` line.
- **Quorum queues count peeks differently per version.** Up to RabbitMQ 4.2 every requeue raises
  `x-delivery-count` and counts towards `delivery-limit`, so peeking can dead-letter or drop a
  message. Since 4.3 a requeue only raises `x-acquired-count` and does not count (verified by the
  integration tests on 3.13 and every 4.x line).
- **Streams cannot be peeked**: `basic.get` is answered with `540 not supported by stream
queues`. The stream reader uses an AMQP consumer with `x-stream-offset` instead; it needs the
  AMQP port reachable from the rabbit-ui server.
- **Stream offsets are chunk-based.** `last` starts at the last chunk the broker wrote (a few
  messages, not one), and a timestamp starts at the chunk that contains it, so a read from a time
  may show slightly older messages. There is no "next" option: the live tail covers new messages.
- **The stream reader cannot tell "end of stream" from "slow broker"**: it stops after 1.5 s
  without a delivery, and after 15 s in total.
- **The live tail adds load.** Its queue receives a copy of every matching message. Direct
  exchanges can only be tailed one routing key at a time (no wildcard); the default exchange cannot
  be tailed at all. The full firehose (`rabbitmq_tracing` / `amq.rabbitmq.trace`) sees everything
  but costs far more and is left to the stock tooling.
- **The tail queue is declared as classic explicitly**: a vhost whose default queue type is
  quorum would otherwise refuse an exclusive queue.
- **Moving uses a dynamic shovel** with `src-delete-after: queue-length`: it moves the ready
  messages counted when the shovel starts, then deletes itself – often within a second, so the UI
  treats "shovel gone" as "done". From 4.0 both ends are `predeclared`, so the shovel never
  declares a queue. RabbitMQ 3.13 rejects those keys ("Unrecognised terms"), so there the shovel
  redeclares the existing queues – harmless, and rabbit-ui checks that the destination exists first.
- **Management statistics lag** by up to the stats interval (5 s by default): a queue that just
  received dead-lettered messages may still show 0. The server therefore does not refuse moving
  out of an "empty" queue; a really empty one makes the shovel finish at once.
- **"Replay to original" is offered only when unambiguous**: exactly one queue's dead-letter
  exchange can reach the queue (binding keys ignored, so the check errs towards "ambiguous").
  `x-death` of individual messages is not consulted – one DLQ often collects several queues.
- The default exchange has no name in the API path; RabbitMQ addresses it as `amq.default`.
- Publishing through the management API has no publisher confirms: `routed: true` only means a
  queue accepted the message. There is no batch endpoint, so many copies are published one
  request each.
- `user_id` must equal the user rabbit-ui connects as, or the broker closes the channel.
- Peeked payloads are cut off after 50 000 bytes; the viewer says when.
- Message templates live in the browser (`localStorage`, per connection); share them by export.

### Shovels

- **RabbitMQ 4.x reports almost every connection failure as the same text** – "failed to connect
  to destination" covers a wrong password, a refused port, an unknown host, a missing vhost and TLS
  errors alike. rabbit-ui lists the likely causes and offers a connectivity check, which tells them
  apart.
- The connectivity check runs **from the rabbit-ui server's network**, not from the broker node.
  A host that only the broker can resolve (e.g. a cluster-internal service name) fails the check
  but may work for the shovel – and the reverse: `localhost` means a different machine for each.
- Direct URIs (`amqp://`, `amqp:///vhost`) are checked through the management API instead.
- AMQP 1.0 endpoints are not checked yet.
- TLS certificate paths in shovel URIs (`cacertfile`, `certfile`, `keyfile`) refer to the **broker
  node's** filesystem. rabbit-ui cannot read them, so a remote TLS check that fails only because of
  an untrusted CA is reported as a warning and repeated without verification.
- **Shovel URIs, including passwords, are stored as runtime parameters** and returned in plain text
  by `/api/parameters/shovel` to `policymaker` / `administrator` users. rabbit-ui replaces passwords
  with `***` before sending definitions to the browser and puts them back on save when host, port
  and user are unchanged (or match a saved connection's AMQP URL). Exports contain `***` as well.
- Picking a **saved connection** as an endpoint uses its AMQP URL. That URL must be reachable from
  the broker node running the shovel, not just from rabbit-ui.
- Shovel definitions need the `policymaker` tag, status needs `monitoring` and
  `rabbitmq_shovel_management`; with only one of them the list degrades and says why.
- A shovel that is still connecting, or retrying a connection that fails, can be missing from the
  status list for seconds at a time; it is shown as _pending_.
- Static shovels (from `rabbitmq.conf` / `advanced.config`) are read-only.
- **Deleting a shovel while a restart still connects** (within milliseconds) crashes its
  connection and, on 3.13, leaves a status entry stuck in _starting_ with no definition. It
  disappears when a shovel of the same name is created and deleted again.
- Shovels appear on the topology graph when one of their ends is in the vhost shown; the other end
  is drawn as a _remote_ node.

### Federation

- **The upstream set name `all` is implicit** – it means every upstream of the vhost, and a
  parameter named `all` is ignored. rabbit-ui refuses to create one.
- A set member naming an **upstream that does not exist is skipped silently**; listing one
  upstream twice opens two connections but `/api/federation-links` reports one link.
- Upstream URIs, including passwords, are stored as runtime parameters; rabbit-ui masks them as
  for shovels. `/api/federation-links` masks credentials itself.
- Upstreams, sets and policies need the `policymaker` tag; link status needs `monitoring` and
  `rabbitmq_federation_management`. With only one of them the page degrades and says why.
- Link restart (`DELETE /api/federation-links/vhost/{vhost}/{id}/{node}/restart`) answers 204;
  the link reconnects within seconds.
- The upstream URI must be reachable from the broker node, not from rabbit-ui; there is no
  connectivity check for upstreams yet.

### Topology editing

- **Definitions import silently skips** queues and exchanges that already exist with different
  properties – the broker reports success and keeps the old object. The import preview marks
  them as _conflict_ and leaves them unselected.
- **Quorum queues and streams reject conditional deletes** (`if-empty`, `if-unused`); the option is
  hidden for them.
- Per-vhost definition exports omit the `vhost` field; rabbit-ui fills it in to compare them.
- RabbitMQ 4.2+ **leaves internal exchanges out of a definitions export** but keeps their
  bindings, so the file fails to import again (`resources_missing`, exchange not found).
  rabbit-ui's export puts them back from the exchange list. It also exports exchanges without the
  `internal` field; the import preview and Compare read a missing one as `false`.
- The binding id (`properties_key`) is returned URL-encoded by the API (`a.%23`).
- RabbitMQ 4.x rejects transient (non-durable) non-exclusive queues by default; the queue form
  warns about it. Quorum queues and streams are always durable.
- The queue purge endpoint answers **HTTP 406** to `Accept: application/json` (it returns no
  body); rabbit-ui sends `application/json, */*;q=0.1`.
- Every write is checked against the server and connection read-only flags on the server and
  logged as an `audit` line (connection, action, target, result).

### Topology

- The routing simulator cannot model plugin exchange types (consistent hash, random, custom); a
  delayed-message exchange is simulated as its `x-delayed-type`.
- Changes made in rabbit-ui can be reverted by GitOps tooling (definitions import on boot,
  Messaging Topology Operator).
- **Measured size limits** (1 050 nodes / 1 200 edges, small cloud VM, Chromium): the server builds
  the topology in < 0.2 s, the layout (ELK, in a web worker) takes ~1 s, the first frame appears
  after ~3 s, and zooming costs ~0.25 s per step. Up to a few hundred nodes the view is fluid;
  beyond ~1 000 use search, focus mode or _group by prefix_ (which collapsed this test graph to 102
  nodes). Only visible elements are rendered once the graph exceeds 300 nodes. On 5 000 queues and
  10 000 bindings (2026-12) the whole graph takes ~21 s to lay out, so above 1 500 objects it opens
  grouped (~2 s); the default exchange's implicit bindings are left out of the layout.
- Clients (docs/topology.md#clients): publish edges need `management.rates_mode = detailed`,
  which costs the broker memory and CPU per channel and exchange; with the default `basic` only
  consumers are drawn. At most 100 publishing channels are read per refresh – the busiest by
  messages published so far, not by current rate. A client publishing only to the default
  exchange has no publish edge while _Default exchange_ is hidden.
- Image export: PNGs of graphs larger than about 16 M pixels are drawn smaller (browser canvas
  limits); the SVG has no such limit but uses the viewer's fonts.
- Rates exist per exchange and per queue, not per binding. An edge is animated when its source
  exchange routes messages _and_ its target queue receives them – an approximation.
- The graph is per vhost. Shovels to and from other vhosts or brokers and federation upstreams are
  drawn with a _remote_ node. Federation is drawn from its links only: without the `monitoring`
  tag, or before a policy starts a link, there is no edge.
- The topology is fetched with unpaged list requests; brokers with tens of thousands of objects
  per vhost will be slow to load.
- AMQP 1.0 / MQTT / STOMP clients appear only as connections.

### rabbit-ui server

- Without authentication (`auth.mode: none`, the default) the server refuses to listen anywhere
  but loopback, unless `auth.allowRemote` says a proxy in front authenticates.
- Sessions live in the server's memory: a restart signs everyone out, and several replicas need
  sticky sessions. In exchange, signing out revokes a session at once.
- `auth.mode: rabbitmq`: the session keeps the user's broker password in the server's memory
  until it ends, because every broker call is made with it. A password changed at the broker
  takes effect at the next sign-in; until then the old one is refused and pages show broker
  errors. A live stream (topology events, tail) that is already open keeps running after sign-out
  until the browser closes it – the UI does so when it shows the sign-in page.
- `auth.mode: rabbitmq` needs the management, monitoring or administrator tag – RabbitMQ answers
  `401 Not management user` without one, and rabbit-ui says so instead of "wrong password".
- OIDC: signing out ends the rabbit-ui session only, not the session at the provider – the next
  sign-in may go through without a password prompt. Groups are read from the ID token, not from
  the userinfo endpoint.
- Connections added in the UI are stored in `<dataDir>/connections.json` with file mode `0600`,
  in plain text. Prefer config-file connections with secrets from environment variables or files
  for shared deployments. The desktop app encrypts that file with the operating system's
  keychain – except on Linux without GNOME Keyring or KWallet, where it stays plain and the
  Connections page warns ([desktop.md](desktop.md#saved-connections)).
- Kubernetes discovery reaches clusters through their in-cluster service names
  (`<service>.<namespace>.svc`), so it works only from inside the cluster or with a resolver
  that knows them – a `kubectl proxy` outside gives the list but not the brokers. Only the
  Cluster Operator's `RabbitmqCluster` is discovered, not brokers installed by other charts. A
  cluster with only TLS listeners needs its CA in `NODE_EXTRA_CA_CERTS`
  ([kubernetes.md](kubernetes.md#discovery)).
- Topology Operator resources that reach their broker through a `connectionSecret` instead of a
  `rabbitmqClusterReference` cannot be matched to a connection and mark nothing. Users, vhosts,
  permissions, super streams and schema replication are not marked.
- The requests log keeps the last 500 broker calls in the server's memory only: a restart
  empties it, each replica keeps its own, and AMQP work is not in it
  ([navigation.md](navigation.md#requests)).
- Connection exports hold no passwords, tokens, URL credentials or client certificates; each
  imported connection needs its secret again ([configuration.md](configuration.md#import-and-export)).
