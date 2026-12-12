# Federation

How the Federation page reads upstreams, upstream sets, policies and links, what the upstream and
set forms write, and how passwords stay on the server. Broker quirks are in
[compatibility.md](compatibility.md#federation).

## What the page shows

Federation copies messages from exchanges and queues of other brokers (_upstreams_) into this one.
Three things make it work, and the page shows all three per vhost:

- **upstreams** – runtime parameters `federation-upstream`: where to connect and how;
- **upstream sets** – runtime parameters `federation-upstream-set`: named lists of upstreams;
- **policies** with `federation-upstream` (one upstream) or `federation-upstream-set` (a set) –
  they decide _which_ exchanges and queues federate. Without a policy an upstream does nothing.

Each exchange or queue a policy matches gets one **link** per upstream
(`GET /api/federation-links`, needs `monitoring` and `rabbitmq_federation_management`). The link
table shows its state (`running`, `starting`, `error`, `shutdown`), the broker's error text and
when it last changed.

`federationOverview` (`packages/core/src/federation/overview.logic.ts`) joins them: for each upstream
the sets that list it, the policies that use it (directly, through a set or through `all`) and
its links; for each set its members that do not exist and the policies naming it.

Upstreams, sets and policies need the `policymaker` tag, links need `monitoring`. With only one of
them the page shows what it can and says what is hidden and why.

## Upstreams

The upstream form (`packages/core/src/federation/upstream.logic.ts`) maps to the parameter's keys:

| Form                  | Parameter key            | Notes                                                           |
| --------------------- | ------------------------ | --------------------------------------------------------------- |
| URIs                  | `uri`                    | a string for one URI, a list for several (tried in turn)        |
| Exchange / queue      | `exchange`, `queue`      | upstream object name; empty means "same name as here"           |
| Acknowledgement mode  | `ack-mode`               | `on-confirm` (default), `on-publish`, `no-ack` – the last warns |
| Prefetch count        | `prefetch-count`         | at least 1                                                      |
| Reconnect delay       | `reconnect-delay`        | seconds, at least 0                                             |
| Max hops              | `max-hops`               | exchanges only, at least 1                                      |
| Expires / message TTL | `expires`, `message-ttl` | exchanges only: the upstream's buffer queue, in ms              |
| Trust user-id         | `trust-user-id`          |                                                                 |

Unset numbers are left out, so the broker's defaults apply. Keys the form does not know are kept
as they are (`extra`). The URI field is the same builder as the shovel editor's, including the
pick of a saved connection; the URI must be reachable **from the broker node**, not from
rabbit-ui.

## Upstream sets

A set (`packages/core/src/federation/upstream-set.logic.ts`) is a list of members, each an upstream name
with an optional exchange or queue that overrides the upstream's own.

- The name **`all` is reserved**: RabbitMQ treats `federation-upstream-set: all` as every upstream
  in the vhost and ignores a parameter with that name. The form refuses it.
- A member naming an upstream that does not exist is **skipped silently** by the broker; the form
  warns, and the set table marks it.
- Listing an upstream twice opens two connections but shows as one link; the form warns.

## Masked passwords

Upstream URIs, passwords included, are stored as runtime parameters. As with
[shovels](shovels.md#masked-passwords), the server replaces every password with `***` before the
definition leaves it and, on save, puts the stored password back for a URI with the same host,
port and user (or takes it from a saved connection's AMQP URL). If neither has it, saving fails
with "Password for … is unknown – enter it in the URI". The audit log records the masked values.

## Links

A link can be restarted (`DELETE /api/federation-links/vhost/{vhost}/{id}/{node}/restart`): the
broker drops the connection and opens it again, which helps after fixing DNS, a certificate or a
password on the other side. Restarting does not change any definition.

Links are also drawn on the topology graph, from the upstream (a _remote_ node) to the local
exchange or queue, in the link's state ([topology.md](topology.md#federation-edges)).

## Writes

Saving and deleting upstreams and sets and restarting a link go through `WriteGuard.write`
(`federation.upstream.save`, `federation.upstream.delete`, `federation.set.save`,
`federation.set.delete`, `federation.link.restart`) and need the `operator` role, like shovels.
Read-only connections reject them on the server. Deleting confirms; on a `prod` connection the
user types the name. Policies that start federation are edited on the Policies page.

## Code map

| Concern                                   | Where                                 |
| ----------------------------------------- | ------------------------------------- |
| Upstream and set forms, validation, joins | `packages/core/src/federation/`       |
| Service, routes                           | `apps/server/src/modules/federation/` |
| Page, tables, editors                     | `packages/ui/src/modules/federation/` |
