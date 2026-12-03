# Messages

Publishing test messages and looking into queues. Everything goes through the Management HTTP API
and changes the broker, so it all runs through the write guard. Broker quirks are in
[compatibility.md](compatibility.md#messages).

## Publisher

The form (`MessageDraft`, `packages/core/src/messages/draft.ts`) holds:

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
3. The result counts routed messages and lists the positions no queue received. The API cannot
   unpublish, so a failure stops the run: messages before it stay published and the result says
   where it stopped. A failure on the first message is an ordinary error.

On a `prod` connection publishing asks for confirmation.

## Templates

A template is the whole form plus custom variables (`MessageTemplate`,
`packages/core/src/messages/templates.ts`).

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
(`peekSideEffects`, `messages/peek.ts`):

- redelivery flag and changed order, always when putting back;
- on quorum queues before RabbitMQ 4.0: the delivery count grows towards `delivery-limit` (the
  argument wins over the policy key); since 4.0 only `x-acquired-count` grows;
- with consumers attached: messages they hold unacknowledged are invisible.

Streams are refused on the server (and disabled in the UI): `basic.get` does not work on them.

### Viewer

Each message shows its payload as pretty JSON, text, hex dump or base64 – whichever apply
(`payloadViews`, `hexDump`), properties, headers, and the **dead-letter history** from `x-death`
(`deathRecords`, `messages/dead-letter.ts`): queue, reason in words, count, the exchange and
routing keys it was originally published with, and when. `x-death` is read defensively – a
publisher can set any header. Payloads are cut off after 50 000 bytes and the viewer says so.

## Entry points

`/c/<connection>/messages?vhost=…&tab=publish|peek&exchange=…&queue=…` opens the page pre-filled.
The topology side panel links to it: _Publish a message here_ on exchanges, _Peek messages_ on
queues (not on internal exchanges or streams).

## Code map

| Concern                                  | Where                                     |
| ---------------------------------------- | ----------------------------------------- |
| Draft, templates, payload, x-death, peek | `packages/core/src/messages/`             |
| Client calls                             | `ManagementClient.publish`, `getMessages` |
| Service and routes                       | `apps/server/src/modules/messages/`       |
| Page                                     | `packages/ui/src/modules/messages/`       |
| Publisher, templates                     | `…/messages/publish/`                     |
| Peek and viewer                          | `…/messages/peek/`                        |
