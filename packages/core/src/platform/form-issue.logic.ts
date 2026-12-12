import type { FormIssue } from './form-issue.dto.js';

/** Errors block saving; warnings and info explain consequences. */
export function hasErrors(issues: readonly FormIssue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}
