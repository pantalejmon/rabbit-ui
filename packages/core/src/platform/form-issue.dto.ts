/** A message about one form field, from the validation that the UI and the server share. */
export interface FormIssue {
  /** Form path, e.g. `src.uris.0`, `dest.name`, `name`. */
  field: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
}
