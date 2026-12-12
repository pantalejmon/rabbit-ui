import { CSRF_HEADER } from '@rabbit-ui/core/platform/auth-contract.constants';
import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem.dto';
import { ApiError } from './api.error';

/** The signed-in session's CSRF token, sent with every request that is not a GET. */
let csrfToken: string | undefined;

export function setCsrfToken(token: string | undefined): void {
  csrfToken = token;
}

/** JSON request to the rabbit-ui server. Throws `ApiError` for anything but 2xx. */
export async function request<TResult>(
  method: string,
  path: string,
  body?: unknown,
): Promise<TResult> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  if (method !== 'GET' && csrfToken) {
    headers[CSRF_HEADER] = csrfToken;
  }
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { error: 'network', message: 'The rabbit-ui server is not reachable' });
  }
  if (res.status === 204) {
    return undefined as TResult;
  }
  const json = (await res.json().catch(() => undefined)) as unknown;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      (json as ApiProblem | undefined) ?? { error: 'internal', message: `HTTP ${res.status}` },
    );
  }
  return json as TResult;
}

/** `/api/connections/<id>` with the id encoded. */
export function connectionPath(connId: string): string {
  return `/api/connections/${encodeURIComponent(connId)}`;
}

/** Builds a query string, skipping undefined values. */
export function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      search.set(key, value);
    }
  }
  const queryString = search.toString();
  return queryString ? `?${queryString}` : '';
}

/** Any error as an `ApiProblem`, for display. */
export function problemOf(error: unknown): ApiProblem {
  if (error instanceof ApiError) {
    return error.problem;
  }
  return { error: 'internal', message: error instanceof Error ? error.message : String(error) };
}

/** Validation details (`{ path, message }[]`) joined for a one-line error, or the message. */
export function problemText(error: unknown): string {
  const apiProblem = problemOf(error);
  const details = Array.isArray(apiProblem.details)
    ? (apiProblem.details as Array<{ message?: string }>)
        .map((issue) => issue.message)
        .filter(Boolean)
    : [];
  return details.length > 0 ? details.join(' · ') : apiProblem.message;
}
