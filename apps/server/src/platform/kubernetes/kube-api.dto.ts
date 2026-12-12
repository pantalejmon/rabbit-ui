export interface KubeApiOptions {
  /** API server URL; in a pod, built from `KUBERNETES_SERVICE_HOST` / `_PORT` when unset. */
  url?: string | undefined;
  /** Bearer token file – read on every request, since projected tokens rotate. */
  tokenFile?: string | undefined;
  /** CA bundle of the API server. */
  caFile?: string | undefined;
}
