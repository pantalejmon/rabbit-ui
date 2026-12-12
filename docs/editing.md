# Editing

Everything that changes a broker: topology objects, policies and definitions import. Shovels
follow the same rules and are described in [shovels.md](shovels.md). Broker quirks are in
[compatibility.md](compatibility.md#topology-editing).

## Write guard

Every write goes through `WriteGuard.write` (`apps/server/src/platform/write.guard.ts`):

1. **The role is enforced on the server.** Each action needs a least role (`ACTION_ROLE` in
   `packages/core/src/platform/access.logic.ts`); a lower one is refused with `access_denied` before
   the broker is called ([access control](configuration.md#access-control)).
2. **Read-only is enforced on the server.** The server-wide `readOnly` flag and the
   connection's `readOnly` flag both reject the write with `read_only` before the broker is
   called. The UI hides or disables edit controls for both, but that is only a mirror.
3. **One `audit` log line per write** – the signed-in user, connection, action (`queue.create`,
   `binding.delete`, `policy.set`, `definitions.import`, …), target and result, also when the write fails.

A route that writes without the guard is a bug. Reads that need a role – the definitions export,
which holds every broker user's password hash, and the shovel connectivity check – call
`WriteGuard.assertAllowed`.

## Audit log

Each write the guard runs is recorded once, whether it worked or not
(`apps/server/src/platform/audit.log.ts`, entry shape in
`packages/core/src/platform/audit-contract.dto.ts`): time, user, connection, vhost, action, target,
result and duration, and for policies and shovels the object **before and after**. Shovel URIs are
recorded with `***` for passwords, as everywhere else.

- **stdout**: one JSON log line per entry (`"audit": {…}`), for the cluster's log collection.
- **File**: with `server.auditFile` (`RABBIT_UI_AUDIT_FILE`) every entry is also appended as one
  JSON line, in order, to a file created with mode `0600`. A file that cannot be written stops
  the server at start-up; a later append that fails is logged as an error and the write stands.
- **Audit log page** (Settings): the last 1000 entries, newest first, with a filter and the
  before/after of each. Admins only (`audit.read`), since entries name every connection. The
  in-memory list starts empty after a restart – the log and the file keep the rest.

## Topology objects

Edit mode is switched on in the topology toolbar (only on writable connections). Then:

- **Create exchange / queue** – drawers with type-aware forms: queue type (classic, quorum,
  stream), common arguments as fields and the rest as raw arguments. `validateQueue` and
  `validateExchange` (`packages/core/src/topology/object-validation.logic.ts`) run in the browser while
  typing and again on the server.
- **Bind** – drag from the dot on an exchange's right edge to a queue or another exchange: every
  card the binding may end on is outlined while dragging, and it can be dropped anywhere on the
  card. The drawer asks for the routing key (or headers arguments). The default exchange cannot
  be a binding source, as in RabbitMQ. Outside edit mode the cards show no connection dots.
- **Bind from the side panel** – _Bind to…_ on an exchange, _Bind from an exchange…_ on a queue or
  an exchange: a list of every object the binding may end (or start) at, filtered by typing, Enter
  picks the first (`editing/BindingPicker.tsx`). Then the same drawer as after a drag. This works
  from the keyboard and between objects far apart on a large graph; it needs the right to create
  bindings.
- **Edit a binding** – _Edit binding_ in the binding's side panel (clicking its label selects
  it); it needs the right to create and to delete bindings. See [Bindings](#bindings).
- **Edit a queue or exchange** – _Edit queue_ / _Edit exchange_ in the node's side panel. See
  [Editing queues and exchanges](#editing-queues-and-exchanges).
- **Unbind, purge, delete** – in the node's or edge's side panel (danger zone).

Outside edit mode the side panel only reads: it shows no edit, bind, purge or delete buttons, but
on a writable connection a _Turn on Edit_ button where those would be, so nothing changes by a
stray click while browsing (#129).

### Editing queues and exchanges

RabbitMQ fixes an object's type, durability and arguments when it is declared; changing them
means declaring it again. The drawer is the create form filled with the current settings, the
name included (a new name renames), and lists what saving will do. The server
(`RecreateService`, `POST /api/connections/:id/{queues,exchanges}/:vhost/:name/edit`) checks
everything before the first write – the rights for every step, the form, that a new name is
free – then runs the steps in the background; the drawer follows `GET …/edits/:job`. Each step is
a write through `WriteGuard` with its own audit line. The plan is pure
(`packages/core/src/topology/recreate.logic.ts`):

- **Queue, same name** – a temporary queue `<name>.rabbit-ui-edit-<time>` with the new settings
  gets the bindings, the old queue loses them, its messages move over, it is deleted and
  declared again with the new settings, and the same happens back. A queue is always bound
  before the one it replaces is unbound, so a message may reach both for a moment (at least
  once) but never neither.
- **Queue, new name** – the same once, into the new queue.
- **Exchange, same name** – delete, declare again, make its bindings again both ways (to queues
  and exchanges, and from other exchanges). While it does not exist, publishing to it fails
  with a channel error and messages routed to it are dropped.
- **Exchange, new name** – declare the new one, bind it like the old one, delete the old one.

Refused before any write: built-in exchanges, exclusive queues, streams (their messages cannot be
moved out), and **queues with consumers**. A consumer keeps the messages it has not acknowledged
– with an unlimited prefetch, all of them – and they would go with the queue; on a test broker
1000 messages were lost that way. Before each queue is deleted the server checks again that it
has no consumer, so an application that subscribes during the edit stops the edit instead.

The drawer warns about what an edit cannot carry over: messages published straight to a queue's
name (the default exchange) between deleting and declaring it again, applications that declare
the object with the old settings (`PRECONDITION_FAILED` afterwards), and – for a new name –
everything that still names the old one: producers, consumers, policies matching by name,
dead-letter and alternate-exchange settings, shovels and federation links (listed from the
graph).

#### Moving messages

- **Over AMQP** when the connection has an AMQP URL: batches of 200 are taken with
  `basic.get`, published to the new queue through the default exchange with publisher confirms
  and `mandatory`, and acknowledged only once all are confirmed – a failure leaves them in the
  old queue. Properties and headers are kept; a `user_id` other than the connection's user is
  dropped (the broker would refuse it). Counts and consumers are read exactly with
  `queue.declare` (passive).
- **By a shovel** otherwise, when the shovel plugin is enabled – as the Move tool does
  ([messages.md](messages.md#move-and-replay)); the Management API's counts lag by a statistics
  interval, so each check waits for it.
- **Neither**: only an empty queue can be edited.

Moving repeats while messages keep arriving (up to 5 rounds). Edits live in server memory: a
restart forgets them (a temporary queue left behind is named after the edit), and with several
replicas the progress is on the replica that started it ([kubernetes.md](kubernetes.md)).

### Bindings

RabbitMQ cannot change a binding: source, destination, routing key and arguments are its
identity. Editing one therefore replaces it, on the server (`PUT /api/connections/:id/bindings`,
`ObjectEditService.replaceBinding`):

1. The server reads the bindings between the two ends and finds the edited one by its
   `properties_key`; gone means 404 and nothing is written.
2. Same routing key and arguments (in any order) – nothing to do.
3. The new binding is added first, so messages keep reaching the destination, then the old one
   is removed. Each is a write through `WriteGuard` with its own audit line
   (`binding.create`, `binding.delete`); both rights are checked before the first.
4. If removing the old one fails, the error says the new one exists and the old one must be
   deleted by hand.

The form edits the routing key, or the match and headers of a headers exchange; other arguments
of a binding are kept as they are.

The server refuses to "create" an object that already exists (HTTP 409): a declare with the same
properties silently does nothing, and one with different properties fails with
`PRECONDITION_FAILED`, so neither does what the user meant.

### Confirmations

- Every destructive action (delete, purge, unbind) asks for confirmation in a dialog that names
  the object and says what is lost.
- On connections tagged **`prod`** the user types the object name
  (`requiresTypedConfirmation`). `staging` and `prod` also get a coloured band at the top of the
  window.
- Conditional deletes (`if-empty`, `if-unused`) are offered only where the broker supports them –
  not for quorum queues and streams.
- Objects the Messaging Topology Operator declares are flagged _Kubernetes_, and deleting one
  warns that the operator may put it back ([kubernetes.md](kubernetes.md#topology-operator)).
  The warning does not block the delete.

## Policies

The policies page lists user and operator policies per vhost. The editor:

- offers the definition keys valid for the chosen `apply-to` (`policies/policy-keys.constants.ts`);
  operator policies accept only their subset;
- validates the pattern as a regular expression (also on the server);
- previews **which objects the policy matches and whether it wins** (`policyMatches`,
  `packages/core/src/policies/policy-matches.logic.ts`). Only one policy applies to an object – the
  highest priority among those matching in the same vhost – so a match that another policy
  overrides is shown with the winner's name. The preview uses a topology snapshot up to 15 s old.

A row opens the editor; _Delete_ sits in the editor's header, with the same confirmation as
everywhere (the object's name typed on `prod`), as on the shovel and federation pages.

Definitions of two policies are never merged; operator policies cap numeric limits of the user
policy (the lower value wins). See [topology.md](topology.md#implicit-edges-and-policy-resolution).

## Definitions

- **Export** – the selected vhost, or the whole cluster with _All virtual hosts_, as the broker
  returns it, downloaded as JSON. RabbitMQ 4.2+ leaves internal exchanges out of its export but
  keeps their bindings; rabbit-ui puts them back from the exchange list
  (`withInternalExchanges`), so the file imports again.
- **Import preview** – the file is compared with the broker's current definitions
  (`diffDefinitions`, `packages/core/src/definitions/diff.logic.ts`); every item is marked:

  | Status    | Meaning                                                                                                                                        |
  | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
  | New       | not on the broker yet                                                                                                                          |
  | Unchanged | identical – importing it does nothing                                                                                                          |
  | Update    | policies, permissions, users, parameters: the import overwrites them                                                                           |
  | Conflict  | a queue or exchange with different properties – the broker would **keep the old one and still report success**; delete and recreate it instead |

  Conflicts start unselected. Per-vhost exports omit the `vhost` field; it is filled in on both
  sides before comparing. An exchange without `internal` (a RabbitMQ 4.2+ export) counts as not
  internal.

- **Import** – only the selected items are sent (`selectDefinitions`), as one guarded write.
  The request body is limited to 5 MB.

## Compare

The **Compare** page sets a _source_ (how it should be) against a _target_ (what to bring in
line): each side is a saved connection with one vhost or all of them, or a definitions file. A
vhost on one side needs a vhost on the other; then the source's objects are compared as if they
lived in the target's vhost, so `staging` can be checked against `prod`.

- **Live sides** come from `GET /api/connections/:id/definitions/snapshot`, built from the list
  endpoints instead of a definitions export: it needs no `administrator` tag and no admin role,
  carries no users or permissions, and masks passwords in parameter URIs. Policies and parameters
  the broker user may not read are left out with a note. Exclusive queues are dropped, as in an
  export. A snapshot and an export of the same vhost compare equal (integration test).
- **Files** never leave the browser – the comparison (`compareTopology`,
  `packages/core/src/definitions/compare.logic.ts`) runs there.
- **What is compared**: exchanges, queues, bindings, policies and runtime parameters, by the same
  fields as the import preview. Built-in exchanges, the default exchange's bindings and objects
  marked `x-internal-purpose` (federation's own exchange and queue) are left out; a missing
  `x-queue-type` counts as `classic`, a missing exchange `internal` as `false` (RabbitMQ 4.2+
  exports leave it out); URI passwords are masked on both sides first. A file the broker exported
  itself on RabbitMQ 4.2+ also lacks internal exchanges, so they show as only on the live side
  (exports from rabbit-ui have them; [compatibility.md](compatibility.md#topology-editing)).

Each item is _only in source_, _only in target_, _changed_ (with the fields that differ, both
sides shown) or _same_, and says what aligning the target takes:

| Action   | When                                                                     |
| -------- | ------------------------------------------------------------------------ |
| Import   | only in source, or a changed policy or parameter – in the alignment file |
| Recreate | a changed queue or exchange – an import would silently keep the old one  |
| By hand  | only in target (import never deletes), or a parameter with a masked URI  |

**Graph** draws both sides as one topology (`compareGraph`,
`packages/core/src/definitions/compare-graph.logic.ts`) with the topology page's canvas: exchanges,
queues, bindings, dead-letter and alternate-exchange edges and shovels, built from each side's
definitions with the same policy resolution as the live graph. Each node and edge is _only in
source_ (green), _only in target_ (red, dashed), _changed_ (amber) or the same; nodes also say it
in a flag, and clicking one shows the differing properties of both sides. Where both sides have
an object, the target's version is drawn. Unchanged objects stay for context, dimmed unless _Show
unchanged_ is on. Nodes compare by type, flags, arguments, policy name and **effective policy**,
so a changed policy shows on every queue it changes; edges by their ends, the dead-letter
routing key and where the setting comes from. Built-in exchanges are drawn only where bindings
use them, on both sides alike. Shovels are drawn, as on the live graph, only when one of their
URIs points into the target vhost – a shovel of `shop` that reads and writes `shop` is not drawn
when `shop` is compared with `staging`, though the list has it. Federation links are runtime
state and not drawn; message counts are left out.

**Alignment file** downloads the _import_ items as definitions (`alignmentDefinitions`), in the
target vhost and as the source has them (`x-queue-type: classic` kept). Import it on the
Definitions page, which previews it once more against the broker.

## Code map

| Concern                            | Where                                                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| Validation, typed confirmation     | `packages/core/src/topology/object-validation.logic.ts`                                         |
| Policy keys, matching, preview     | `packages/core/src/policies/`                                                                   |
| Definitions diff, compare          | `packages/core/src/definitions/`                                                                |
| Write guard                        | `apps/server/src/platform/write.guard.ts`                                                       |
| Object, policy, definitions routes | `apps/server/src/modules/{topology,policies,definitions}/`                                      |
| Queue and exchange edits           | `packages/core/src/topology/recreate.logic.ts`, `apps/server/src/modules/topology/recreate*.ts` |
| Topology editing UI                | `packages/ui/src/modules/topology/editing/`                                                     |
| Policies, definitions UI           | `packages/ui/src/modules/{policies,definitions}/`                                               |
