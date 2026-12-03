# Editing

Everything that changes a broker: topology objects, policies and definitions import. Shovels
follow the same rules and are described in [shovels.md](shovels.md). Broker quirks are in
[compatibility.md](compatibility.md#topology-editing).

## Write guard

Every write goes through `WriteGuard.write` (`apps/server/src/platform/write-guard.ts`):

1. **The role is enforced on the server.** Each action needs a least role (`ACTION_ROLE` in
   `packages/core/src/platform/access.ts`); a lower one is refused with `access_denied` before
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
(`apps/server/src/platform/audit-log.ts`, entry shape in
`packages/core/src/platform/audit-contract.ts`): time, user, connection, vhost, action, target,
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
  `validateExchange` (`packages/core/src/topology/object-validation.ts`) run in the browser while
  typing and again on the server.
- **Bind** – drag from an exchange to a queue or another exchange; the drawer asks for the
  routing key (or headers arguments). The default exchange cannot be a binding source, as in
  RabbitMQ.
- **Unbind, purge, delete** – in the node's or edge's side panel (danger zone).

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

## Policies

The policies page lists user and operator policies per vhost. The editor:

- offers the definition keys valid for the chosen `apply-to` (`policies/policy-keys.ts`);
  operator policies accept only their subset;
- validates the pattern as a regular expression (also on the server);
- previews **which objects the policy matches and whether it wins** (`policyMatches`,
  `packages/core/src/policies/policy-matches.ts`). Only one policy applies to an object – the
  highest priority among those matching in the same vhost – so a match that another policy
  overrides is shown with the winner's name. The preview uses a topology snapshot up to 15 s old.

Definitions of two policies are never merged; operator policies cap numeric limits of the user
policy (the lower value wins). See [topology.md](topology.md#implicit-edges-and-policy-resolution).

## Definitions

- **Export** – the selected vhost, or the whole cluster with _All virtual hosts_, as the broker
  returns it, downloaded as JSON.
- **Import preview** – the file is compared with the broker's current definitions
  (`diffDefinitions`, `packages/core/src/definitions/diff.ts`); every item is marked:

  | Status    | Meaning                                                                                                                                        |
  | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
  | New       | not on the broker yet                                                                                                                          |
  | Unchanged | identical – importing it does nothing                                                                                                          |
  | Update    | policies, permissions, users, parameters: the import overwrites them                                                                           |
  | Conflict  | a queue or exchange with different properties – the broker would **keep the old one and still report success**; delete and recreate it instead |

  Conflicts start unselected. Per-vhost exports omit the `vhost` field; it is filled in on both
  sides before comparing.

- **Import** – only the selected items are sent (`selectDefinitions`), as one guarded write.
  The request body is limited to 5 MB.

## Code map

| Concern                            | Where                                                      |
| ---------------------------------- | ---------------------------------------------------------- |
| Validation, typed confirmation     | `packages/core/src/topology/object-validation.ts`          |
| Policy keys, matching, preview     | `packages/core/src/policies/`                              |
| Definitions diff                   | `packages/core/src/definitions/diff.ts`                    |
| Write guard                        | `apps/server/src/platform/write-guard.ts`                  |
| Object, policy, definitions routes | `apps/server/src/modules/{topology,policies,definitions}/` |
| Topology editing UI                | `packages/ui/src/modules/topology/editing/`                |
| Policies, definitions UI           | `packages/ui/src/modules/{policies,definitions}/`          |
