import type { FormIssue } from '@rabbit-ui/core/platform/form-issue.dto';

/** Validation messages for one field (and its sub-fields). */
export function FieldIssues({ issues, field }: { issues: readonly FormIssue[]; field: string }) {
  const own = issues.filter((i) => i.field === field || i.field.startsWith(`${field}.`));
  return (
    <>
      {own.map((issue, n) => (
        <span
          key={n}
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
