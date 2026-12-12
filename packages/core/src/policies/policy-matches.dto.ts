export interface PolicyMatchRow {
  nodeId: string;
  name: string;
  /** `exchange` or the queue type. */
  kind: string;
  /** True when this policy is the one RabbitMQ applies. */
  applied: boolean;
  /** The policy that wins instead, when `applied` is false. */
  overriddenBy?: string;
}
