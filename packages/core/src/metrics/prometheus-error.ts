/** A Prometheus endpoint or server could not be read; `message` says why, for the person who configured it. */
export class PrometheusError extends Error {
  override readonly name = 'PrometheusError';
}
