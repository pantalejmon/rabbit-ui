import type { EditIssue } from '@rabbit-ui/core/topology/object-validation.dto';

/** Validation messages for one field. */
export function EditIssues({ issues, field }: { issues: readonly EditIssue[]; field: string }) {
  return (
    <>
      {issues
        .filter((issue) => issue.field === field)
        .map((issue, index) => (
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
