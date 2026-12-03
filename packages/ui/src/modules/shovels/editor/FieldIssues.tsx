import type { ShovelIssue } from '@rabbit-ui/core/shovels/validation';

/** Validation messages for one field (and its sub-fields). */
export function FieldIssues({ issues, field }: { issues: readonly ShovelIssue[]; field: string }) {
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
