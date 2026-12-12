# Navigation

How to get around without the mouse: the command palette and the keyboard shortcuts; and the
requests log, which shows what rabbit-ui asked the broker.

## Needs attention

The Overview page opens with what someone should look at, worst first, each a link to where it is:
queues that are not running, terminated shovels, failing federation links, and queues with ready
messages but no consumer – the most messages first, streams left out (they keep their messages for
readers to come). Ten of each kind at most, with a count of the rest.

The server works the list out (`GET /api/connections/:id/attention`, `core/overview/attention.logic.ts`)
from every queue of the broker with six columns, so the browser gets a few hundred bytes even on a
large broker. That read takes about 0.5 s on 6 000 queues, so the list refreshes every 15 s at
most, whatever the refresh setting. Shovels and federation links are left out when the user or the
broker cannot list them.

## Command palette

`Ctrl+K` (`Cmd+K` on macOS), or the search box in the middle of the top bar, opens a search over everything
you can jump to or do from where you are:

| Group         | What it lists                                                 | Where it goes                                  |
| ------------- | ------------------------------------------------------------- | ---------------------------------------------- |
| Go to         | the sections of the menu, Connections and the audit log       | the section, keeping the current vhost         |
| Connections   | every other configured connection, with its environment       | the same section on that connection            |
| Virtual hosts | the other vhosts of the current connection                    | the same section in that vhost                 |
| Queues        | the queues of the current vhost, with their type              | the topology, focused on the queue             |
| Exchanges     | the exchanges of the current vhost (not the default exchange) | the topology, focused on the exchange          |
| Shovels       | every shovel of the connection, with its vhost and state      | the shovel list with that shovel's editor open |
| Actions       | switch the theme, collapse or expand the navigation           | done in place                                  |

**Opening a queue or exchange** shows the topology focused on it – its details open and the graph
reduced to the hops around it – even when a view filter hides it (`amq.*`, the default exchange,
exclusive or auto-delete queues). How many hops is picked next to the search field (1, 2 or 3,
2 by default); the choice is remembered in the browser and shared with the explorer in the
navigation rail. A link opens the deepest focus up to that choice that stays readable – at most
40 objects (`readableDepth`), else one hop – since two hops around a queue bound to a fan-out
exchange can be the whole vhost. The focus buttons in the side panel show how many objects each
depth would bring (`neighborhoodSizes`, on the whole graph). Links carry `?focus=queue:<name>` or `exchange:<name>`, not the node id: wouter
decodes the query string once more before parsing it, which broke ids with encoded parts – every
object of the `/` vhost.

**The focus lives in the URL.** `?focus=` stays while the object is focused and changes with it –
focusing another one from its panel adds a history entry, clearing the focus removes the
parameter – so a focused view can be shared, survives a reload, and Back steps through what was
looked at (`useFocusParam.ts`: whichever of URL and page changed last wins). `&hops=` carries the
depth next to it, so a shared link shows the same neighbourhood; a new depth for the same object
replaces the history entry rather than adding one, and a link without `hops` opens the readable
depth above. _Copy link_ in the side panel's header copies the link to the selected queue or
exchange, with the depth when it is the focused one.

Queues and exchanges need a vhost, so they are listed only on pages that have one. They and the
shovels are loaded when the palette opens (and cached like the rest of the app's data), so the
footer says _Loading objects…_ for a moment on a large broker, and says so when a list could not be
loaded – the other groups still work.

**Matching.** Every word of the query has to match the name or the secondary text (type, vhost,
state, environment). Better matches come first: the exact name, then a name starting with the word,
then the word at the start of a part of the name (`created` in `orders.created`), then anywhere in
it, then its letters in order with gaps (`ordcr`). A match in the name always beats one in the
secondary text, and within the same quality the groups keep their order. At most 50 results are
listed – typing narrows the rest.

**Keys.** `Up` and `Down` move, `Enter` opens, `Escape` (or the close button, or a click outside)
closes. `Ctrl+K` again also closes it.

Modules add their own entries as a `CommandSource` (`platform/shell/palette/commands.dto.ts`) – a query
key and a loader, handed to the shell from `App.tsx`, so the shell does not import modules.

## Keyboard shortcuts

| Keys               | Where    | Does                                                                 |
| ------------------ | -------- | -------------------------------------------------------------------- |
| `Ctrl+K` / `Cmd+K` | anywhere | opens or closes the command palette                                  |
| `/`                | topology | focuses the search                                                   |
| `Enter` / `Space`  | topology | opens the focused node (`Tab` moves between nodes) like a click      |
| `Escape`           | topology | leaves a field, then closes the details panel, then clears the focus |
| `Escape`           | overlays | closes the palette, a drawer, a menu or a dialog                     |
| `Tab` on a page    | anywhere | the first stop is _Skip to content_, which jumps past the navigation |

The palette's shortcut works in text fields too – `Ctrl+K` is not a typing key there. A
confirmation opened from a drawer takes `Escape` first (capture phase), so the drawer and the
form in it stay open.

## Requests

_Requests_ in the status bar opens what rabbit-ui asked the broker and what came back: the last
500 Management API and Prometheus calls (`REQUEST_LOG_ENTRIES`), newest first, each with method,
path and query, status, time taken and the broker's reason when it failed. _Failed only_ keeps the
calls without a successful answer (no response, or status 400 and up); _This connection only_
is on while a connection is open. The list refreshes at the page's refresh interval.

- **What is recorded.** A wrapper around the fetch of every client the server makes
  (`platform/request.log.ts`, `observedFetch`) – never a request or response body, since those
  carry shovel URIs, passwords and message payloads, and never headers. The reason of an error
  is read from a copy of its body (`reason`, else `error`, at most 300 characters). AMQP work
  (event watcher, stream reader, live tail, shovel checks) is not an HTTP call and is not listed.
- **Who a call was for.** Each HTTP request runs in an `AsyncLocalStorage` context naming its
  user, which the calls it causes inherit. The live topology poller marks its own calls _Live
  topology_ rather than inheriting whoever opened the feed; anything else outside a request is
  _rabbit-ui_.
- **Who sees what.** A user sees the calls their requests caused, plus background calls made with
  the connection's own credentials (whose answers every user sees anyway) or with their own
  broker login (`auth.mode: rabbitmq`). Admins of all connections – the role that reads the audit
  log – see every call. `GET /api/requests` (`?errors=true`, `?connection=<id>`) filters on the
  server.
- The log lives in the server's memory: a restart empties it, and with several replicas each
  keeps its own. In the desktop app the drawer also shows where the server writes its log and
  opens that folder ([desktop.md](desktop.md#logs)).
