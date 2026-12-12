export interface QueueLengthLimit {
  /** Maximum number of ready messages. */
  limit: number;
  /** Where the value in force comes from. */
  source: 'argument' | 'policy';
}
