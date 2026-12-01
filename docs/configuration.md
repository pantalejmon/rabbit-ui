# Configuration

rabbit-ui reads, in increasing precedence: built-in defaults → YAML config file →
`RABBIT_UI_*` environment variables → command-line flags.

```sh
rabbit-ui --config rabbit-ui.config.yaml   # or RABBIT_UI_CONFIG=…
```

## Config file

```yaml
server:
  host: 127.0.0.1 # bind address; anything else prints a warning until auth exists
  port: 15680
  readOnly: false # reject every write against brokers
  allowConnectionEdit: true # allow adding / editing connections from the UI
  dataDir: ./data # where UI-added connections are stored (unset = memory only)
  # uiDir: ./public         # built UI; auto-detected
  logLevel: info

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
