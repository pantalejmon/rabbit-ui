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

connections:
  - id: prod-eu # optional, derived from name
    name: Production EU
    managementUrl: https://rabbitmq.example.com # /api is appended; path prefixes are kept
    amqpUrl: amqps://rabbitmq.example.com:5671 # optional, used by later features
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

### Quick-start connection

Without a config file, one connection can be defined entirely from the environment – handy for
`docker run`:

| Variable                           | Meaning                   |
| ---------------------------------- | ------------------------- |
| `RABBIT_UI_MANAGEMENT_URL`         | Management URL (required) |
| `RABBIT_UI_USERNAME` / `_PASSWORD` | Credentials               |
| `RABBIT_UI_AMQP_URL`               | Optional AMQP URL         |
| `RABBIT_UI_CONNECTION_NAME`        | Display name              |
| `RABBIT_UI_ENVIRONMENT`            | `dev`, `prod`, …          |
| `RABBIT_UI_CONNECTION_READ_ONLY`   | `true` / `false`          |

## Authentication

```yaml
auth:
  mode: basic # none (default) | basic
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

Sessions are kept in memory and identified by an `HttpOnly`, `SameSite=Lax` cookie with a fresh
random id on every sign-in. `secureCookie: auto` adds `Secure` when the request came over HTTPS –
behind a TLS-terminating proxy that needs `server.trustProxy: true`. A restart signs everyone out,
and more than one replica needs sticky sessions.

Every API request needs a session, except `/api/meta`, `/api/auth/session`, `/api/auth/login` and
the health checks. Every request that is not a GET also needs the session's CSRF token in the
`x-csrf-token` header, which the UI sends by itself. After ten failed sign-ins from one address
that address must wait 15 minutes; at most four sign-ins are checked at the same time.
