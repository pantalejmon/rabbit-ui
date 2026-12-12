/** One sample of the Prometheus text exposition format (docs/topology.md#prometheus). */
export interface Sample {
  name: string;
  labels: Readonly<Record<string, string>>;
  value: number;
}
