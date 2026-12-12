import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem.dto';

/** A non-2xx answer from the rabbit-ui server, carrying its `ApiProblem` body. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: ApiProblem,
  ) {
    super(problem.message);
  }
}
