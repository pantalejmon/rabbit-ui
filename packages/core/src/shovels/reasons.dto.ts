export interface ReasonExplanation {
  /** Short, human headline. */
  title: string;
  /** What to check, most likely cause first. */
  hints: string[];
  /** Whether a connectivity check (run from rabbit-ui) can narrow it down. */
  suggestCheck: boolean;
  /** The end the reason names, when it names one. */
  side?: 'source' | 'destination';
}
