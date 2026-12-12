# Messages

Publishing test messages, looking into queues and streams, watching an exchange and moving
messages. Publish, peek and move use the Management HTTP API; the stream reader and the live tail
open an AMQP connection (the connection's AMQP URL, pointed at the vhost). Everything that changes
the broker runs through the write guard. Broker quirks are in
[compatibility.md](compatibility.md#messages).

The tools are tabs of one page (`?tab=`). A tab stays as it was when another one is opened – a
draft, peeked messages, stream pages – until the vhost or connection changes. The live tail is the
exception: leaving its tab stops it, since it holds a queue on the broker.

## Publisher

The form (`MessageDraft`, `packages/core/src/messages/draft.logic.ts`) holds:

| Part       | Notes                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| Target     | Exchange (empty = default exchange) and routing key                                                           |
| Payload    | JSON (validated), text (UTF-8) or binary (base64; a loaded file becomes base64)                               |
| Headers    | Typed rows: string, number, boolean – the broker receives real numbers and booleans                           |
| Properties | Content type and encoding, persistence, priority, ids, reply-to, expiration, type, app and user id, timestamp |

Empty properties are not sent. `validateDraft` checks the **rendered** first message, because a
placeholder may turn into the number a JSON payload needs.

Under the routing key, a preview runs the [routing simulator](topology.md#routing-simulator) on a
topology snapshot of the vhost (at most 15 s old): which queues the message lands in, or that it
would be dropped.

### Publishing

`POST /api/connections/:id/messages/publish` takes **already rendered** messages:

1. The browser renders the batch (`renderBatch`): `count` copies (1–1 000), placeholders filled
   per copy, `{{seq}}` running from 1.
2. The server validates every message with zod (known property keys only, AMQP short-string
   limits, priority 0–255) and publishes them one by one in order, inside one
   `WriteGuard.write` (`message.publish`).
3. The result counts routed messages and lists the positions no queue received. When all were
   routed it names the queues they should have reached – the route preview's answer when the
   batch was sent, since the API only says _routed_ – each a link to Peek. The API cannot
   unpublish, so a failure stops the run: messages before it stay published and the result says
   where it stopped. A failure on the first message is an ordinary error.

On a `prod` connection publishing asks for confirmation.

## Templates

A template is the whole form plus custom variables (`MessageTemplate`,
`packages/core/src/messages/templates.logic.ts`).

- **Placeholders** `{{name}}` work in the routing key, payload, message id, correlation id, type
  and header values. Built-ins: `{{uuid}}` (a new v4 UUID at every use), `{{now}}` (ISO time),
  `{{seq}}` (position in the batch). Custom variables override built-ins. Unknown placeholders are
  listed under the variables and sent as written. Values are inserted as they are – a value with
  quotes inside a JSON string breaks the JSON, which the validation then reports.
- **Storage**: per connection in the browser (`localStorage`, key
  `rabbit-ui.messages.templates.<connection>`). Saving under an existing name replaces it.
- **Sharing**: export writes `{ "version": 1, "templates": [...] }`. Import reads such a file
  defensively – unknown fields are ignored, mistyped ones fall back to defaults, entries without a
  name or message are reported and skipped – and merges by name.

## Peek

`POST /api/connections/:id/messages/peek` fetches up to 100 messages with `basic.get`:

| Mode               | Ack mode            | Effect                                                  |
| ------------------ | ------------------- | ------------------------------------------------------- |
| Peek and put back  | `ack_requeue_true`  | Messages return to the queue, marked `redelivered`      |
| Consume and remove | `ack_requeue_false` | Messages are acknowledged and deleted – confirmed first |

Both are writes (`message.peek`, `message.consume`): refused on read-only connections, one
`audit` line each. Consuming confirms; on `prod` the user types the queue name.

Before fetching, the panel lists the side effects for the chosen queue and mode
(`peekSideEffects`, `messages/peek.logic.ts`):

- redelivery flag and changed order, always when putting back;
- on quorum queues up to RabbitMQ 4.2: the delivery count grows towards `delivery-limit` (the
  argument wins over the policy key); since 4.3 only `x-acquired-count` grows;
- with consumers attached: messages they hold unacknowledged are invisible.

Streams are refused on the server (and disabled in the UI): `basic.get` does not work on them.
The panel offers the stream reader instead.

### Viewer

Each message shows its payload as pretty JSON, text, hex dump or base64 – whichever apply
(`payloadViews`, `hexDump`), properties, headers, and the **dead-letter history** from `x-death`
(`deathRecords`, `messages/dead-letter.logic.ts`): queue, reason in words, count, the exchange and
routing keys it was originally published with, and when. `x-death` is read defensively – a
publisher can set any header. Payloads are cut off after 50 000 bytes and the viewer says so.

The viewer (`…/messages/viewer/`) is shared by peek, the stream reader and the live tail; they
differ only in the leading column (position, `#offset`, time received).

## Stream reader

`POST /api/connections/:id/messages/stream` reads one page of a stream (`StreamReader`,
`apps/server/src/modules/messages/stream.reader.ts`):

1. A short-lived AMQP connection consumes the stream with `x-stream-offset`: `first`, `last`
   (start of the last chunk), a numeric offset, or a time (sent as an AMQP timestamp; the broker
   starts at the chunk containing it).
2. Every delivery is acknowledged at once – stream consumers get credit per ack – and handed to
   `StreamPage` (`messages/stream.page.ts`), which applies the filter (payload text, header present or
   equal) and decides when to stop: enough matches, 10 000 messages scanned, no delivery for 1.5 s
   (the end), or 15 s in total.
3. The result carries `nextOffset` (last offset seen + 1); _Load more_ continues from it.

Not a write: the consumer only moves its own offset and is gone when the read returns, so it works
on read-only connections. The offset arrives as the `x-stream-offset` header and is shown as
`#offset`, not repeated as a header.

## Live tail

`GET /api/connections/:id/messages/tail?vhost&exchange&pattern` is a server-sent event stream of
`TailEvent`s (`messages/tail.logic.ts`): `started`, `message`, and a final `ended` with the reason.

- **Queue**: server-named, exclusive, auto-delete, non-durable, explicitly classic,
  `x-max-length` 1 000 with `drop-head`. It goes away with the AMQP connection – when the tail
  stops, the browser leaves, or the server shuts down.
- **Binding** (`tailBinding`): topic → pattern or `#`; fanout → everything; headers →
  `x-match: all` without keys, i.e. everything; direct and other types → the key typed. The
  default exchange cannot be bound to.
- **Rate limit**: the server sends at most 50 messages a second and acknowledges only what it sent
  (prefetch 100). The backlog stays in the capped queue on the broker, so a busy exchange never
  piles up in rabbit-ui.
- It is a write (`message.tail`): it declares a queue and a binding. Read-only connections get
  403 before the stream opens. At most 10 tails run per rabbit-ui server.
- Because it must be a GET (EventSource cannot POST), the CORS preflight does not protect it: a
  request whose `Sec-Fetch-Site` is `cross-site` or `same-site` is refused, so another web page
  cannot start tails through the user's browser.
- The browser keeps the newest 500 messages. _Pause_ stops the list from moving (arrivals are
  counted and shown on resume), _Clear_ empties it, the filter searches routing keys and payloads
  already received. The EventSource is closed on `ended` and on any error, so it never
  reconnects into a second tail by itself.

## Move and replay

`POST /api/connections/:id/messages/move` moves the ready messages of a queue to another queue
or to an exchange (with an optional routing key; empty keeps each message's own):

- It creates a dynamic shovel `rabbit-ui-move-<queue>-<time>` (`moveShovelValue`,
  `messages/move.logic.ts`): local `amqp:///<vhost>` URIs (the shovel runs as the user who created it),
  `src-delete-after: queue-length`, `ack-mode: on-confirm`, both ends `predeclared` (from 4.0;
  3.13 does not know the keys).
- The server checks first that the shovel plugin is available, the source is not a stream, the
  destination exists and differs from the source. One guarded write (`message.move`).
- Progress: the UI polls the shovel list. Gone means done (the shovel deleted itself); terminated
  means it failed – the reason is explained and the shovel can be removed from the same panel.
- **Replay to original**: on a dead-letter queue the panel offers the queue the messages came
  from when exactly one queue's dead-letter exchange reaches it (`deadLetterSources`). With
  several candidates it offers one replay button per queue and leaves the choice to the user –
  the message's `x-death` (first in the peek viewer) names the queue it died in, and the viewer
  offers _Move messages back to <that queue>_, which opens Move with both queues filled in
  (`?tab=move&queue=…&to=…`). A link that names another object opens its tool afresh.

Moving confirms; on `prod` the user types the source queue name.

## Entry points

`/c/<connection>/messages?vhost=…&tab=publish|peek|stream|tail|move&exchange=…&queue=…` opens the
page pre-filled. The topology side panel links to it: _Publish a message here_ and _Live tail_ on
exchanges (not internal ones), _Peek messages_ and _Move messages_ on queues, _Read stream_ on
streams.

## Code map

| Concern                                  | Where                                                          |
| ---------------------------------------- | -------------------------------------------------------------- |
| Draft, templates, payload, x-death, peek | `packages/core/src/messages/`                                  |
| Stream page, tail binding, move shovel   | `…/messages/stream.logic.ts`, `tail.logic.ts`, `move.logic.ts` |
| Client calls                             | `ManagementClient.publish`, `getMessages`                      |
| Service and routes                       | `apps/server/src/modules/messages/`                            |
| AMQP: stream reader, tail                | `stream.reader.ts`, `exchange.tail.ts`                         |
| One AMQP connection per job              | `apps/server/src/platform/amqp/amqp.session.ts`                |
| Page                                     | `packages/ui/src/modules/messages/`                            |
| Publisher, templates                     | `…/messages/publish/`                                          |
| Peek / stream / tail / move              | `…/messages/peek/`, `stream/`, `tail/`, `move/`                |
| Message viewer                           | `…/messages/viewer/`                                           |
