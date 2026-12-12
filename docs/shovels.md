# Shovel manager

How the shovel form maps to RabbitMQ's runtime parameter, which URI mistakes are caught, how
passwords stay on the server and what the connectivity check can and cannot tell. Broker quirks are
in [compatibility.md](compatibility.md#shovels).

## List

The list merges two sources (`mergeShovels`, `packages/core/src/shovels/list.logic.ts`):

- **definitions** – `GET /api/parameters/shovel` (needs `policymaker`), passwords replaced by
  `***` before they leave the server;
- **status** – `GET /api/shovels` (needs `monitoring` and `rabbitmq_shovel_management`).

Either may be missing; the list says which one and why. A shovel that is defined but has no
status yet is shown as _pending_ – it is still connecting, which can take several seconds. Static
shovels (from the broker config) have status only and are read-only.

A terminated shovel's reason is explained by `explainShovelReason` (`shovels/reasons.logic.ts`): a
short headline and the likely causes, most likely first. RabbitMQ 4.x reports almost every
connection failure as "failed to connect to destination", so the explanation names the host of
that end (`failedEndpoint`) and the editor of a terminated shovel **runs the connectivity check on
opening** – it only reads, and its answer (unresolvable host, refused login, missing queue) is
usually the decisive one.

Export writes the selected definitions (all, when none is selected) to JSON (passwords stay `***`); import saves each shovel
of such a file and reports per shovel, so one failure does not stop the others.

## Form ⇄ parameter

`shovelFormFromValue` and `shovelValueFromForm` (`shovels/form.logic.ts`) convert between the editor's
form and the parameter value stored at `/api/parameters/shovel/{vhost}/{name}`.

| Form                                                    | Parameter keys                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Source / destination protocol                           | `src-protocol`, `dest-protocol` (`amqp091`, `amqp10`)                           |
| URIs (several = failover, random order)                 | `src-uri`, `dest-uri` (string or list)                                          |
| Source: queue / exchange / address                      | `src-queue` · `src-exchange` + `src-exchange-key` · `src-address`               |
| Destination: queue / exchange / keep original / address | `dest-queue` · `dest-exchange` + `dest-exchange-key` · neither · `dest-address` |
| Use existing objects only                               | `src-predeclared`, `dest-predeclared`                                           |
| Prefetch                                                | `src-prefetch-count`                                                            |
| Delete after                                            | `src-delete-after`: `never`, `queue-length` or a message count                  |
| Acknowledgement                                         | `ack-mode`: `on-confirm` (default), `on-publish`, `no-ack`                      |
| Forward / timestamp headers                             | `dest-add-forward-headers`, `dest-add-timestamp-header`                         |
| Reconnect delay (s)                                     | `reconnect-delay`                                                               |

Keys the form does not model are kept in `extra` and written back unchanged, so saving a shovel
created elsewhere never drops settings. The **Definition** tab shows the exact value and the
equivalent `rabbitmqctl` / HTTP command.

The vhost a shovel is _defined in_ is not necessarily the vhost it reads from or writes to – that
is set by the URIs.

## URI rules

`amqp[s]://[user[:password]@]host[:port][/vhost][?param=value&…]` – `shovels/amqp-uri.logic.ts` exists
for these gotchas:

- The vhost is **one percent-encoded path segment**; the default vhost `/` is `%2F`.
- `amqp://host` (no path) is the default vhost, but `amqp://host/` is a vhost with an **empty**
  name – a classic misconfiguration, flagged as a warning.
- `amqp://` or `amqp:///vhost` without a host is a **direct** connection to the broker node that
  runs the shovel; credentials are ignored and TLS does not apply.
- TLS options are query parameters, and their file paths (`cacertfile`, `certfile`, `keyfile`)
  refer to the **broker node's** filesystem.
- Port 5671 with `amqp://`, port 5672 with `amqps://` and TLS parameters on `amqp://` are flagged.

The URI builder offers three ways to fill a URI: this broker (direct), a saved rabbit-ui
connection (its AMQP URL – which must be reachable from the broker node, not only from
rabbit-ui), or custom fields. Pickers list the queues and exchanges of the chosen broker.

Validation (`validateShovel`) separates **errors** (block saving: missing name, URI or target,
invalid numbers, a queue shovelled into itself on the same broker) from **warnings** and **info**
(`no-ack` can lose messages, `on-publish` can lose them if the destination fails, a
self-deleting shovel).

## Masked passwords

Shovel URIs, passwords included, are stored by RabbitMQ as runtime parameters. rabbit-ui never
sends them to the browser:

1. The server replaces every password with `***` (`redactShovelValue`).
2. On save and on check, `restoreMaskedPasswords` puts the real password back, taken from the
   stored definition with the **same host, port and user**, or else from a saved connection's
   AMQP URL with the same host, port and user.
3. If neither has it, saving fails with "Password for … is unknown – enter it in the URI". The
   check skips that endpoint instead of testing the mask.

Changing the host, port or user of a URI therefore needs the password typed again.

## Connectivity check

`POST /api/connections/:id/shovels/check` (`apps/server/src/modules/shovels/shovel-connectivity.check.ts`, one `shovel-endpoint.check.ts` per end):

- **Direct URIs** are checked through the Management API of the connection: vhost exists, the
  queue or exchange exists unless the shovel declares it.
- **Remote URIs** are tested by opening a real AMQP connection from the rabbit-ui server
  (6 s timeout) and passively declaring the queue or exchange. The URI, the connection, TLS and
  the object are reported as separate steps, and a failed connection comes with a hint (unknown
  host, refused port, TLS, credentials, missing vhost) – the distinction RabbitMQ's own reason
  lacks.
- The check runs from **rabbit-ui's network**: DNS, firewalls and TLS trust can differ from the
  broker node's, and the result says so. An untrusted-CA failure is repeated without verification
  and reported as a warning, since the CA file on the broker node cannot be read.
- AMQP 1.0 endpoints are not checked yet.

## Writes

Save, delete and restart go through `WriteGuard.write` (`shovel.save`, `shovel.delete`,
`shovel.restart`), so read-only connections reject them on the server and each leaves one `audit`
log line. Deleting confirms; on a `prod` connection the user types the shovel name.

## Code map

| Concern                              | Where                              |
| ------------------------------------ | ---------------------------------- |
| URI, form, validation, secrets, list | `packages/core/src/shovels/`       |
| Service, routes, connectivity check  | `apps/server/src/modules/shovels/` |
| Page, state labels, endpoint URIs    | `packages/ui/src/modules/shovels/` |
| Table, filter, export / import       | `…/shovels/list/`                  |
| Editor drawer, endpoint, review      | `…/shovels/editor/`                |
