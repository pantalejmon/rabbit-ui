# Kubernetes

rabbit-ui ships a Helm chart in `charts/rabbit-ui`, published as an OCI chart to
`oci://ghcr.io/pantalejmon/charts/rabbit-ui` from every release tag. The chart's `version` and
`appVersion` are the app's version, so chart `0.26.1` runs image `0.26.1`.

```sh
helm install rabbit-ui oci://ghcr.io/pantalejmon/charts/rabbit-ui --version 0.26.1 \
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

## Discovery

With the [RabbitMQ Cluster Operator](https://www.rabbitmq.com/kubernetes/operator/operator-overview)
installed, rabbit-ui can offer every `RabbitmqCluster` as a connection, without listing them:

```yaml
kubernetesDiscovery:
  enabled: true
  namespaces: [messaging, billing] # empty: every namespace
```

- **What is found.** Each `RabbitmqCluster` (`rabbitmq.com/v1beta1`) in the namespaces becomes a
  connection with the id `k8s-<namespace>-<name>`, reached through its client service
  (`http://<service>.<namespace>.svc:15672`, AMQP on `5672`) with the operator's default user
  from the `<name>-default-user` secret. A cluster with only TLS listeners
  (`spec.tls.disableNonTLSListeners`) is reached on `https://…:15671` and `amqps://…:5671`; its
  CA must be trusted through `NODE_EXTRA_CA_CERTS` (mount it with `secretMounts`).
- **Read-only by default.** The default user is an administrator, so discovered connections
  refuse writes unless the cluster says otherwise. Annotations on the `RabbitmqCluster`:

  | Annotation                 | Values                                    | Default                |
  | -------------------------- | ----------------------------------------- | ---------------------- |
  | `rabbit-ui.io/read-only`   | `true`, `false`                           | `true`                 |
  | `rabbit-ui.io/environment` | `dev`, `test`, `staging`, `prod`, `other` | `other`                |
  | `rabbit-ui.io/name`        | display name                              | `<name> (<namespace>)` |

  The defaults themselves are `kubernetes.discovery.readOnly` and `.environment` in `config`.

- **Kept current.** The list is read at start (before the server answers) and every
  `kubernetes.discovery.intervalSeconds` (60, at least 15): new clusters appear, deleted ones
  disappear. When a refresh fails – the API server is unreachable, a permission is missing – the
  connections found before stay, and the Connections page says what failed. A cluster whose
  secret cannot be read is left out with a note there.
- **Not editable.** Discovered connections cannot be changed or removed in the UI, are not part
  of a connections export, and never replace a connection from `connections` with the same id.
- **Permissions.** The chart mounts the service account token and grants `get`/`list` on
  `rabbitmqclusters` and `get` on `secrets`: a Role and RoleBinding in each listed namespace, or
  a ClusterRole and ClusterRoleBinding when `namespaces` is empty. **The ClusterRole lets
  rabbit-ui read every secret in the cluster** – list the namespaces wherever you can.
- **With `auth.mode: rabbitmq`** users sign in with their own RabbitMQ accounts, so no secret is
  read and the chart grants no access to secrets. Passwords are checked against
  `auth.connection`, which may name a discovered connection (`k8s-messaging-orders`); the chart's
  default config has no connection, so set it.

Outside the cluster, set `kubernetes.discovery.apiUrl` (with `tokenFile` and `caFile`, or a
`kubectl proxy` at `http://127.0.0.1:8001`); the environment variables
`RABBIT_UI_KUBERNETES_DISCOVERY=true` and `RABBIT_UI_KUBERNETES_NAMESPACES=a,b` switch it on
without a config file ([configuration.md](configuration.md#kubernetes)).

## Topology Operator

With the [Messaging Topology Operator](https://www.rabbitmq.com/kubernetes/operator/using-topology-operator)
as well, discovery also reads its resources and marks the objects they declare on the discovered
connection, so nobody changes in rabbit-ui what Kubernetes owns:

| Resource         | Marks                   |
| ---------------- | ----------------------- |
| `Queue`          | the queue               |
| `Exchange`       | the exchange            |
| `Binding`        | the binding             |
| `Policy`         | the policy              |
| `OperatorPolicy` | the operator policy     |
| `Shovel`         | the dynamic shovel      |
| `Federation`     | the federation upstream |

- **Where it shows.** A _Kubernetes_ flag on the graph node and in the Policies, Shovels and
  Federation lists; the details panel and the editors name the resource
  (`Queue messaging/orders-created`) and say why a change made here may not last – the operator
  puts back what the resource declares.
- **Warned, not refused.** Deleting such an object (queue, exchange, binding, policy, shovel,
  upstream) shows the same warning in the confirmation. rabbit-ui does not block it: removing an
  object the operator no longer manages, or fixing one in an emergency, stays possible.
- **Matching.** A resource belongs to the connection of the `RabbitmqCluster` its
  `rabbitmqClusterReference` names (in the reference's namespace, or the resource's own). The
  object is matched by vhost (`/` when the resource names none) and name; a binding by its source,
  destination and routing key – a `Binding` with arguments marks every binding between the same
  ends with that key.
- **Permissions.** The chart grants `get`/`list` on `queues`, `exchanges`, `bindings`,
  `policies`, `operatorpolicies`, `shovels` and `federations` in `rabbitmq.com` with the rest. A
  kind that is not installed is skipped silently; one the service account may not list is named
  on the Connections page.

## Several replicas

Sessions live in memory ([configuration.md](configuration.md#sessions)): a request that lands on
another replica is signed out. With `replicaCount` above 1, set `service.sessionAffinity:
ClientIP` or cookie affinity on the ingress controller (for ingress-nginx:
`nginx.ingress.kubernetes.io/affinity: cookie`). Each replica keeps its own audit page; the audit
lines on stdout and in the file are complete. Queue and exchange edits also run on one replica, which
reports their progress ([editing.md](editing.md#editing-queues-and-exchanges)) – the same affinity
covers them.

## Security defaults

- The pod runs as uid 1000 with a read-only root filesystem, no capabilities, no privilege
  escalation and the `RuntimeDefault` seccomp profile. `/tmp` is an `emptyDir`; `/data` is the
  optional volume from `persistence`.
- The service account token is not mounted unless [discovery](#discovery) is on – rabbit-ui
  calls the Kubernetes API for nothing else.
- `networkPolicy.enabled` admits traffic to the HTTP port only from `networkPolicy.ingressFrom`
  (everyone when empty). Egress stays open unless `networkPolicy.egress` lists rules – brokers and
  the OIDC provider can be anywhere, and DNS must stay allowed if you restrict it.

## Probes

`livenessProbe` calls `/healthz`, `readinessProbe` calls `/readyz`. Neither depends on a broker
being reachable: a broker that is down is shown in the UI, not by restarting rabbit-ui.

## Chart tests

Pull requests lint the chart with `ct lint` and install it into a kind cluster with the image
built from the same commit (`charts/rabbit-ui/ci/*-values.yaml`: the defaults and every optional
resource switched on, discovery included – without the Cluster Operator in that cluster, which
checks that the server starts anyway).
