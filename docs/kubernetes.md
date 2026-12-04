# Kubernetes

rabbit-ui ships a Helm chart in `charts/rabbit-ui`, published as an OCI chart to
`oci://ghcr.io/pantalejmon/charts/rabbit-ui` from every release tag. The chart's `version` and
`appVersion` are the app's version, so chart `0.14.0` runs image `0.14.0`.

```sh
helm install rabbit-ui oci://ghcr.io/pantalejmon/charts/rabbit-ui --version 0.14.0 \
  --namespace rabbit-ui --create-namespace -f values.yaml
```

From a checkout: `helm install rabbit-ui charts/rabbit-ui -f values.yaml`.

## The config file

`config` in the values **is** the rabbit-ui config file ([configuration.md](configuration.md)),
rendered into a ConfigMap and mounted at `/etc/rabbit-ui`. The chart sets `server.host` and
`server.port`; everything else is yours. A changed config rolls the pods – rabbit-ui reads it at
start only. To manage the ConfigMap yourself, set `existingConfigMap` (key
`rabbit-ui.config.yaml`).

The default is `auth.mode: rabbitmq` with no connections: list at least one, and users sign in
with their RabbitMQ accounts.

## Secrets

Never put a password into `config` – the ConfigMap is readable by anyone who may read the
namespace. Two ways to bring a Secret in:

- **As a file** (preferred): `secretMounts` mounts a Secret read-only, and the config refers to
  it with `passwordFile`, `tokenFile`, `clientSecretFile`, `passwordHashFile` or `tls.caFile`.
- **As an environment variable**: `env` with `valueFrom.secretKeyRef` (or `envFrom`), referenced
  as `${VAR}` in the config.

## Example: OIDC and roles

```yaml
config:
  server:
    trustProxy: true # behind the ingress controller
    auditFile: /data/audit.jsonl
  connections:
    - name: Production
      managementUrl: https://rabbitmq.rabbitmq.svc:15671
      username: rabbit-ui
      passwordFile: /var/run/secrets/rabbitmq/password
      environment: prod
      tls:
        caFile: /var/run/secrets/rabbitmq/ca.crt
  auth:
    mode: oidc
    issuer: https://login.example.com/realms/main
    clientId: rabbit-ui
    clientSecretFile: /var/run/secrets/oidc/client-secret
    publicUrl: https://rabbit-ui.example.com
  access:
    defaultRole: viewer
    rules:
      - role: admin
        groups: [platform-team]
      - role: operator
        groups: [developers]

secretMounts:
  - name: rabbitmq
    secretName: rabbitmq-credentials # keys: password, ca.crt
    mountPath: /var/run/secrets/rabbitmq
  - name: oidc
    secretName: rabbit-ui-oidc # key: client-secret
    mountPath: /var/run/secrets/oidc

persistence:
  enabled: true # keeps the audit file across restarts

ingress:
  enabled: true
  className: nginx
  hosts:
    - host: rabbit-ui.example.com
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: rabbit-ui-tls
      hosts: [rabbit-ui.example.com]
```

The OIDC keys are described in [configuration.md](configuration.md#authentication), roles in
[configuration.md](configuration.md#access-control).

## Several replicas

Sessions live in memory ([configuration.md](configuration.md#sessions)): a request that lands on
another replica is signed out. With `replicaCount` above 1, set `service.sessionAffinity:
ClientIP` or cookie affinity on the ingress controller (for ingress-nginx:
`nginx.ingress.kubernetes.io/affinity: cookie`). Each replica keeps its own audit page; the audit
lines on stdout and in the file are complete.

## Security defaults

- The pod runs as uid 1000 with a read-only root filesystem, no capabilities, no privilege
  escalation and the `RuntimeDefault` seccomp profile. `/tmp` is an `emptyDir`; `/data` is the
  optional volume from `persistence`.
- The service account token is not mounted – rabbit-ui does not call the Kubernetes API.
- `networkPolicy.enabled` admits traffic to the HTTP port only from `networkPolicy.ingressFrom`
  (everyone when empty). Egress stays open unless `networkPolicy.egress` lists rules – brokers and
  the OIDC provider can be anywhere, and DNS must stay allowed if you restrict it.

## Probes

`livenessProbe` calls `/healthz`, `readinessProbe` calls `/readyz`. Neither depends on a broker
being reachable: a broker that is down is shown in the UI, not by restarting rabbit-ui.

## Chart tests

Pull requests lint the chart with `ct lint` and install it into a kind cluster with the image
built from the same commit (`charts/rabbit-ui/ci/*-values.yaml`: the defaults and every optional
resource switched on).
