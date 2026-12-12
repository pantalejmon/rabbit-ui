# Configuration

rabbit-ui reads, in increasing precedence: built-in defaults → YAML config file →
`RABBIT_UI_*` environment variables → command-line flags.

```sh
rabbit-ui --config rabbit-ui.config.yaml   # or RABBIT_UI_CONFIG=…
```

## Config file

```yaml
server:
  host: 127.0.0.1 # bind address; anything but loopback needs `auth` (below)
  port: 15680
  readOnly: false # reject every write against brokers
  allowConnectionEdit: true # allow adding / editing connections from the UI
  dataDir: ./data # where UI-added connections are stored (unset = memory only)
  # uiDir: ./public         # built UI; auto-detected
  logLevel: info
  trustProxy: false # behind a reverse proxy: trust X-Forwarded-For / -Proto
  # auditFile: ./audit.jsonl # also append audit entries here (docs/editing.md#audit-log)

connections:
  - id: prod-eu # optional, derived from name
    name: Production EU
    managementUrl: https://rabbitmq.example.com # /api is appended; path prefixes are kept
    amqpUrl: amqps://rabbitmq.example.com:5671 # optional: live events, shovel checks, messages
    # prometheusUrls: [http://rabbit-1:15692, http://rabbit-2:15692] # stats from rabbitmq_prometheus
    # prometheusServer: # …or from a Prometheus server that scrapes the cluster
    #   url: https://prometheus.example.com
    #   selector: 'rabbitmq_cluster="prod-eu"'
    #   username: rabbit-ui # or token / tokenFile
    #   passwordFile: /var/run/secrets/prometheus/password
    username: rabbit-ui
    password: ${RABBITMQ_PASSWORD} # ${VAR} and ${VAR:-default} are interpolated
    # passwordFile: /var/run/secrets/rabbitmq/password
    # token / tokenFile: OAuth 2 bearer token instead of username/password
    environment: prod # dev | test | staging | prod | other – colours the UI
    # color: '#ff4d4f'
    readOnly: true
    timeoutMs: 15000
    tls:
      caFile: ./ca.pem
      # certFile / keyFile: client certificate
      # insecureSkipVerify: true   # development only
```

Relative paths are resolved against the config file's directory.

## Environment variables

| Variable                           | Meaning                            |
| ---------------------------------- | ---------------------------------- |
| `RABBIT_UI_CONFIG`                 | Config file path                   |
| `RABBIT_UI_HOST`, `RABBIT_UI_PORT` | Bind address and port              |
| `RABBIT_UI_READ_ONLY`              | `true` / `false`                   |
| `RABBIT_UI_ALLOW_CONNECTION_EDIT`  | `true` / `false`                   |
| `RABBIT_UI_DATA_DIR`               | Directory for UI-added connections |
| `RABBIT_UI_STATIC_DIR`             | Built UI directory                 |
| `RABBIT_UI_LOG_LEVEL`              | `info`, `debug`, …                 |
| `RABBIT_UI_TRUST_PROXY`            | `true` / `false`                   |
| `RABBIT_UI_AUDIT_FILE`             | Audit file (JSON Lines)            |
| `RABBIT_UI_AUTH_MODE`              | Overrides `auth.mode`              |
| `RABBIT_UI_KUBERNETES_DISCOVERY`   | `true` / `false`                   |
| `RABBIT_UI_KUBERNETES_NAMESPACES`  | Comma-separated namespaces         |

### Quick-start connection

Without a config file, one connection can be defined entirely from the environment – handy for
`docker run`:

| Variable                           | Meaning                   |
| ---------------------------------- | ------------------------- |
| `RABBIT_UI_MANAGEMENT_URL`         | Management URL (required) |
| `RABBIT_UI_USERNAME` / `_PASSWORD` | Credentials               |
| `RABBIT_UI_AMQP_URL`               | Optional AMQP URL         |
| `RABBIT_UI_PROMETHEUS_URLS`        | Optional, comma-separated |
| `RABBIT_UI_CONNECTION_NAME`        | Display name              |
| `RABBIT_UI_ENVIRONMENT`            | `dev`, `prod`, …          |
| `RABBIT_UI_CONNECTION_READ_ONLY`   | `true` / `false`          |

## Editing a connection

The edit form never shows a saved password or token; leaving the field empty keeps it. **Only
while the address stays the same**: when the management URL or the AMQP URL points to another
scheme, host or port – in a save or in _Test connection_ – the request is refused until the
password or token is entered again, so a saved secret never goes to a host it was not given for.
The same holds for a Prometheus server's credentials and its URL.

## Import and export

Administrators move connections between rabbit-ui installations – a server and a desktop app, two
laptops – with **Export** and **Import** on the Connections page
(`GET /api/connections/export`, `POST /api/connections/import`).

- **No secrets leave.** The file holds names, URLs (Prometheus URLs and servers too, with their
  selector), environments, colours, read-only flags, usernames and the CA file and
  `insecureSkipVerify` of TLS settings. Passwords, tokens,
  credentials written into a URL (`https://user:pass@…`) and client certificates and keys are
  left out – the Prometheus server's too. After an import, edit each new connection to give it its
  password or token.
- **Connections from the config file are exported too**, so a server's fixed list can seed a
  desktop app – without the secrets the config file reads from the environment.
- **Nothing is overwritten.** An imported connection whose id exists already is skipped, as is
  one that is invalid; the page lists what was skipped and why. Imported connections are saved
  like those added in the UI (`dataDir`).
- **Bounds.** At most 500 connections per file and 5 MB in the UI; a file of another format or a
  newer version is refused with a message saying so.
- With authentication both need the `admin` role; import also needs
  `server.allowConnectionEdit`.

The file is JSON:

```json
{
  "format": "rabbit-ui/connections",
  "version": 1,
  "exportedAt": "2026-12-04T08:00:00.000Z",
  "connections": [
    {
      "id": "prod-eu",
      "name": "Production EU",
      "managementUrl": "https://rabbitmq.example.com",
      "environment": "prod",
      "auth": { "type": "basic", "username": "rabbit-ui" }
    }
  ]
}
```

## Docker

The image is published to GHCR for `linux/amd64` and `linux/arm64`: `edge` follows `main`, and a
release tag `v1.2.3` publishes `1.2.3`, `1.2` and `latest`. Images are signed with cosign
(keyless, GitHub OIDC) and carry an SBOM and provenance.

```sh
docker run --rm -p 15680:15680 \
  -e RABBIT_UI_MANAGEMENT_URL=https://rabbitmq.example.com \
  -e RABBIT_UI_AUTH_MODE=rabbitmq \
  ghcr.io/pantalejmon/rabbit-ui:edge
# → http://localhost:15680, sign in with a RabbitMQ user
```

The UI's scripts and styles are compressed when the image is built (brotli and gzip, next to each
file – `packages/ui/scripts/compress.mjs`) and sent compressed to browsers that accept it, with
`Vary: Accept-Encoding`: about 0.56 MB instead of 2.4 MB, the layout worker included. The server
does no compression of its own on requests, so a reverse proxy may still compress the API.

- The image listens on `0.0.0.0` (`RABBIT_UI_HOST`), so it **needs authentication** and refuses to
  start without it. `RABBIT_UI_AUTH_MODE=rabbitmq` is the shortest way; for `basic` or `oidc`
  mount a config file and point `RABBIT_UI_CONFIG` at it.
- It runs as the unprivileged `node` user (uid 1000); the application files are read-only to it.
  Mount a writable volume for `dataDir` or `auditFile` if you use them.
- `GET /healthz` answers while the process runs (also the image's `HEALTHCHECK`), `GET /readyz`
  once the configuration is loaded. Neither needs a session nor is logged per request.

For Kubernetes use the Helm chart – [kubernetes.md](kubernetes.md).

Verify a signature:

```sh
cosign verify ghcr.io/pantalejmon/rabbit-ui:edge \
  --certificate-identity-regexp 'https://github.com/pantalejmon/rabbit-ui/' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

## Authentication

```yaml
auth:
  mode: basic # none (default) | basic | oidc | rabbitmq
  users:
    - username: alice
      passwordHash: scrypt$32768$8$1$… # from `rabbit-ui hash-password`
    - username: bob
      passwordHashFile: /var/run/secrets/rabbit-ui/bob # a Kubernetes secret, for example
  session:
    idleTimeoutMinutes: 60 # signed out after this long without a request
    maxAgeHours: 12 # signed out this long after signing in, active or not
    secureCookie: auto # auto | always | never
```

- **`none`** – no sign-in. Allowed only while the server listens on loopback (`127.0.0.1`,
  `localhost`, `::1`); any other `server.host` stops the server at start-up. When a proxy in front
  of rabbit-ui already authenticates users (oauth2-proxy, an ingress with SSO), set
  `auth: { mode: none, allowRemote: true }` – the server then starts with a warning.
- **`basic`** – users from the config file, signing in on rabbit-ui's own page. Only password
  hashes are accepted; make one with

  ```sh
  rabbit-ui hash-password          # asks for the password without echoing it
  printf '%s' "$PW" | rabbit-ui hash-password
  ```

  Hashes are scrypt with the cost stored in the hash.

- **`oidc`** – sign-in with an OpenID Connect provider (Keycloak, Dex, Entra ID, Google, …):

  ```yaml
  auth:
    mode: oidc
    issuer: https://keycloak.example.com/realms/ops # discovery reads /.well-known/openid-configuration
    clientId: rabbit-ui
    clientSecret: ${OIDC_CLIENT_SECRET} # or clientSecretFile; omit for a public client
    publicUrl: https://rabbit-ui.example.com # how browsers reach rabbit-ui
    providerName: Keycloak # on the sign-in button
    # scopes: [openid, profile, email]
    # usernameClaim: preferred_username   # falls back to email, then sub
    # groupsClaim: groups
    # allowedGroups: [rabbitmq-admins]    # only members of one of these may sign in
    # session: { … }                      # as above
  ```

  Register `<publicUrl>/api/auth/oidc/callback` as the redirect URI at the provider. The flow is
  the authorization code flow with PKCE, `state` and `nonce`. A callback is accepted only in the
  browser that started the sign-in, and only once, within 10 minutes. Group membership is read from
  the ID token: the provider must put the groups claim there (in Keycloak, a "Group Membership"
  mapper with "Add to ID token"). The provider is contacted on the first sign-in, not at start-up,
  so rabbit-ui starts while the provider is down. A provider with a private CA needs
  `NODE_EXTRA_CA_CERTS`. `allowHttp: true` allows an `http://` issuer, for a local test provider
  only.

- **`rabbitmq`** – users sign in with their RabbitMQ username and password, and rabbit-ui then
  acts as that broker user on every connection: what they may see and change is what RabbitMQ
  allows them, tags and vhost permissions included.

  ```yaml
  auth:
    mode: rabbitmq
    connection: prod-eu # whose broker checks the password; the first connection when unset
    # session: { … }    # as above
  connections:
    - id: prod-eu
      name: Production EU
      managementUrl: https://rabbit-eu.example.com:15671
      amqpUrl: amqps://rabbit-eu.example.com # no credentials – the user's are added
  ```

  The password is checked with `GET /api/whoami` on that connection; the user needs the
  `management`, `monitoring` or `administrator` tag. Connections must not carry credentials of
  their own (`username`, `password`, `token`, or credentials in `amqpUrl`) – the server refuses to
  start with them, since they would never be used. Adding connections in the UI is turned off, and
  connections saved in `dataDir` are ignored, so nobody borrows their stored passwords. The
  quick-start connection works too: `RABBIT_UI_AUTH_MODE=rabbitmq` with
  `RABBIT_UI_MANAGEMENT_URL` and no username.

The desktop app runs the server in a fifth mode, `desktop`, which only the app sets and a config
file cannot choose: its window is the only caller ([desktop.md](desktop.md)).

## Access control

Without an `access` section everyone who may sign in may do everything. With one, each user gets
a role – per connection where a rule says so:

```yaml
access:
  defaultRole: viewer # anyone no rule names; viewer when unset
  rules:
    - { role: admin, users: [alice] }
    - { role: editor, groups: [rabbitmq-platform] } # OIDC groups, static users' groups
    - { role: operator, groups: [support], connections: [prod-eu] }
```

| Role       | May also                                                                          |
| ---------- | --------------------------------------------------------------------------------- |
| `viewer`   | see everything: topology, overview, policies, shovels, stream reader; compare     |
| `operator` | publish, peek, consume, move and tail messages; purge queues; shovels; federation |
| `editor`   | create and delete exchanges, queues and bindings; policies                        |
| `admin`    | definitions; connections; the audit log                                           |

Each role may do everything the ones above it may. A user's role is the highest one any matching
rule grants, never below `defaultRole`: a rule can raise a role, not lower it. A rule matches by
name (`users`) or by group (`groups`); rules with `connections` apply on those connections only.
Managing connections belongs to no single connection, so only rules without `connections` count
for it. A connection id with a typo makes a rule grant nothing.

Groups come from the OIDC `groupsClaim`, from `groups` on static users
(`{ username: bob, passwordHash: …, groups: [support] }`) and, in `auth.mode: rabbitmq`, from the
user's RabbitMQ tags (`administrator`, `monitoring`, …). In `auth.mode: none` the user is
`anonymous`.

The server checks every action ([write guard](editing.md#write-guard)) and answers
`403 access_denied`; the UI disables what the role cannot do and says why. The broker's own
permissions still apply: an editor whose broker user lacks the `configure` permission is still
refused by RabbitMQ.

## Sessions

Sessions are kept in memory and identified by an `HttpOnly`, `SameSite=Lax` cookie with a fresh
random id on every sign-in. `secureCookie: auto` adds `Secure` when the request came over HTTPS –
behind a TLS-terminating proxy that needs `server.trustProxy: true`. A restart signs everyone out,
and more than one replica needs sticky sessions.

Every API request needs a session, except `/api/meta`, `/api/auth/session`, the sign-in routes
(`/api/auth/login`, `/api/auth/oidc/*`) and the health checks. Every request that is not a GET also needs the session's CSRF token in the
`x-csrf-token` header, which the UI sends by itself. After ten failed sign-ins from one address
that address must wait 15 minutes; at most four sign-ins are checked at the same time.

## Reference

Every key, its default and the environment variable that overrides it. Paths are resolved against
the config file's directory; `${VAR}` and `${VAR:-default}` work in every string.

### `server`

| Key                   | Default                             | Env                               | Meaning                                                               |
| --------------------- | ----------------------------------- | --------------------------------- | --------------------------------------------------------------------- |
| `host`                | `127.0.0.1` (image: `0.0.0.0`)      | `RABBIT_UI_HOST`, `--host`        | Bind address; anything but loopback needs `auth`                      |
| `port`                | `15680`                             | `RABBIT_UI_PORT`, `--port`        | Port                                                                  |
| `readOnly`            | `false`                             | `RABBIT_UI_READ_ONLY`             | Refuse every write against every broker                               |
| `allowConnectionEdit` | `true` (`false` in `rabbitmq` mode) | `RABBIT_UI_ALLOW_CONNECTION_EDIT` | Add, edit and delete connections in the UI                            |
| `dataDir`             | unset – memory only                 | `RABBIT_UI_DATA_DIR`              | Where UI-added connections are stored (`connections.json`, mode 0600) |
| `uiDir`               | auto-detected                       | `RABBIT_UI_STATIC_DIR`            | Built UI                                                              |
| `logLevel`            | `info`                              | `RABBIT_UI_LOG_LEVEL`             | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`          |
| `trustProxy`          | `false`                             | `RABBIT_UI_TRUST_PROXY`           | Trust `X-Forwarded-*` (client address, HTTPS for `Secure` cookies)    |
| `auditFile`           | unset                               | `RABBIT_UI_AUDIT_FILE`            | Also append audit entries here ([editing.md](editing.md#audit-log))   |

Booleans from the environment accept `1`, `true`, `yes`, `on`; anything else is `false`.

### `connections[]`

| Key                                 | Default             | Meaning                                                                                               |
| ----------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------- |
| `id`                                | derived from `name` | Letters, digits, `-`, `_`; used in URLs and `access` rules                                            |
| `name`                              | required            | Shown in the UI                                                                                       |
| `managementUrl`                     | required            | `/api` is appended; a path prefix is kept                                                             |
| `amqpUrl`                           | unset               | Live events, shovel checks, stream reader, live tail                                                  |
| `prometheusUrls`                    | unset               | `rabbitmq_prometheus` listeners, one per node: graph stats ([topology](topology.md#prometheus))       |
| `prometheusServer.url`              | unset               | A Prometheus server scraping the cluster: graph stats ([topology](topology.md#prometheus-server))     |
| `prometheusServer.selector`         | empty               | Label matchers without braces picking the cluster, e.g. `rabbitmq_cluster="prod-eu"`                  |
| `prometheusServer.username`         | unset               | The server's own credentials, also `password`, `passwordFile`, `token`, `tokenFile`                   |
| `username`, `password`              | unset               | Management API credentials (`passwordFile` reads the password)                                        |
| `token`, `tokenFile`                | unset               | OAuth 2 bearer token instead of username and password                                                 |
| `environment`                       | `other`             | `dev`, `test`, `staging`, `prod`, `other` – colours the UI; `prod` asks to type names before deleting |
| `color`                             | by `environment`    | `#rgb` … `#rrggbbaa`                                                                                  |
| `readOnly`                          | `false`             | Refuse writes on this connection                                                                      |
| `timeoutMs`                         | `15000`             | Management API request timeout                                                                        |
| `tls.caFile`, `certFile`, `keyFile` | unset               | CA bundle and client certificate (PEM)                                                                |
| `tls.insecureSkipVerify`            | `false`             | Development only                                                                                      |

The [quick-start connection](#quick-start-connection) is added with the id `default`.

### `auth`

| Key                                | Default                    | Modes          | Meaning                                                        |
| ---------------------------------- | -------------------------- | -------------- | -------------------------------------------------------------- |
| `mode`                             | `none`                     | –              | `none`, `basic`, `oidc`, `rabbitmq`; env `RABBIT_UI_AUTH_MODE` |
| `allowRemote`                      | `false`                    | `none`         | Listen beyond loopback; a proxy authenticates                  |
| `users[]`                          | required                   | `basic`        | `username`, `passwordHash` or `passwordHashFile`, `groups`     |
| `issuer`, `clientId`, `publicUrl`  | required                   | `oidc`         | See [Authentication](#authentication)                          |
| `clientSecret`, `clientSecretFile` | unset (public client)      | `oidc`         |                                                                |
| `scopes`                           | `[openid, profile, email]` | `oidc`         |                                                                |
| `usernameClaim`                    | `preferred_username`       | `oidc`         | Falls back to `email`, then `sub`                              |
| `groupsClaim`                      | `groups`                   | `oidc`         | Read from the ID token                                         |
| `allowedGroups`                    | `[]` – everyone            | `oidc`         | Only members of one of these may sign in                       |
| `providerName`                     | `single sign-on`           | `oidc`         | On the sign-in button                                          |
| `allowHttp`                        | `false`                    | `oidc`         | `http://` issuer, for a local test provider                    |
| `connection`                       | the first connection       | `rabbitmq`     | Whose broker checks passwords                                  |
| `session.idleTimeoutMinutes`       | `60`                       | all but `none` | Signed out after this long without a request                   |
| `session.maxAgeHours`              | `12`                       | all but `none` | Signed out this long after signing in                          |
| `session.secureCookie`             | `auto`                     | all but `none` | `auto`, `always`, `never`                                      |

### `kubernetes`

Discovery of RabbitMQ Cluster Operator clusters as connections
([kubernetes.md](kubernetes.md#discovery)).

| Key                         | Default                | Meaning                                                                |
| --------------------------- | ---------------------- | ---------------------------------------------------------------------- |
| `discovery.enabled`         | `false`                | Env `RABBIT_UI_KUBERNETES_DISCOVERY`                                   |
| `discovery.namespaces`      | `[]` – every namespace | Up to 100; env `RABBIT_UI_KUBERNETES_NAMESPACES`                       |
| `discovery.intervalSeconds` | `60`                   | How often the list is refreshed; at least `15`                         |
| `discovery.readOnly`        | `true`                 | For clusters without a `rabbit-ui.io/read-only` annotation             |
| `discovery.environment`     | `other`                | For clusters without a `rabbit-ui.io/environment` annotation           |
| `discovery.apiUrl`          | in a pod: the cluster  | Kubernetes API server, e.g. `kubectl proxy` at `http://127.0.0.1:8001` |
| `discovery.tokenFile`       | in a pod: the account  | Bearer token, read on every request                                    |
| `discovery.caFile`          | in a pod: the account  | CA bundle of the API server                                            |

### `access`

| Key                               | Default  | Meaning                                     |
| --------------------------------- | -------- | ------------------------------------------- |
| (section absent)                  | –        | Everyone who may sign in is `admin`         |
| `defaultRole`                     | `viewer` | Role of anyone no rule names                |
| `rules[].role`                    | required | `viewer`, `operator`, `editor`, `admin`     |
| `rules[].users`, `rules[].groups` | –        | At least one of them; up to 1000 names each |
| `rules[].connections`             | all      | Connection ids the rule applies to          |

### Other environment variables

| Variable              | Meaning                                                              |
| --------------------- | -------------------------------------------------------------------- |
| `RABBIT_UI_CONFIG`    | Config file path (`--config`)                                        |
| `NODE_EXTRA_CA_CERTS` | Extra CA bundle for HTTPS to brokers and the OIDC provider (Node.js) |

## Recipes

### Locally, against a broker on this machine

```sh
pnpm install && pnpm build
RABBIT_UI_MANAGEMENT_URL=http://localhost:15672 \
RABBIT_UI_USERNAME=guest RABBIT_UI_PASSWORD=guest \
node apps/server/dist/main.js
```

Loopback only, no sign-in. rabbit-ui is not on npm yet; `npx rabbit-ui` comes with the first
release.

### Docker Compose, next to RabbitMQ

```yaml
services:
  rabbitmq:
    image: rabbitmq:4-management
  rabbit-ui:
    image: ghcr.io/pantalejmon/rabbit-ui:edge
    ports: ['15680:15680']
    environment:
      RABBIT_UI_MANAGEMENT_URL: http://rabbitmq:15672
      RABBIT_UI_AMQP_URL: amqp://rabbitmq:5672
      RABBIT_UI_AUTH_MODE: rabbitmq # sign in with a RabbitMQ user (not guest – loopback only)
    depends_on: [rabbitmq]
```

With several brokers or `basic` / `oidc` sign-in, mount a config file instead:

```yaml
rabbit-ui:
  image: ghcr.io/pantalejmon/rabbit-ui:edge
  ports: ['15680:15680']
  environment:
    RABBIT_UI_CONFIG: /etc/rabbit-ui/config.yaml
    PROD_PASSWORD: ${PROD_PASSWORD} # referenced as ${PROD_PASSWORD} in config.yaml
  volumes:
    - ./config.yaml:/etc/rabbit-ui/config.yaml:ro
    - audit:/data # server.auditFile: /data/audit.jsonl
```

### Kubernetes with OIDC

The Helm chart with an example for OIDC, roles, secrets and an ingress:
[kubernetes.md](kubernetes.md#example-oidc-and-roles).

### A read-only view for developers

Everyone signs in, nobody can change anything – on top of a broker user that has read-only
permissions anyway:

```yaml
server:
  host: 0.0.0.0
  readOnly: true # refuses every write on every connection, whatever the role
  allowConnectionEdit: false
auth:
  mode: oidc
  issuer: https://login.example.com/realms/main
  clientId: rabbit-ui
  publicUrl: https://rabbit-ui.example.com
  allowedGroups: [developers]
connections:
  - name: Production
    managementUrl: https://rabbitmq.example.com
    username: rabbit-ui-readonly # `monitoring` tag, read permission only
    passwordFile: /var/run/secrets/rabbitmq/password
    environment: prod
```

To let some people work with messages while others only look, drop `readOnly` and use roles
instead: `access: { defaultRole: viewer, rules: [{ role: operator, groups: [support] }] }`.
