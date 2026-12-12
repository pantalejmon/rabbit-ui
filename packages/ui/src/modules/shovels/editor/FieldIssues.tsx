import type { FormIssue } from '@rabbit-ui/core/platform/form-issue.dto';
import type { JSX } from 'react';

/** Validation messages for one field (and its sub-fields). */
export function FieldIssues({
  issues,
  field,
}: {
  issues: readonly FormIssue[];
  field: string;
}): JSX.Element {
  const own = issues.filter(
    (issue) => issue.field === field || issue.field.startsWith(`${field}.`),
  );
  return (
    <>
      {own.map((issue, index) => (
        <span
          key={index}
          className={
            issue.severity === 'error'
              ? 'field__error'
              : issue.severity === 'warning'
                ? 'field__warning'
                : 'field__hint'
          }
        >
          {issue.message}
        </span>
      ))}
    </>
  );
}
