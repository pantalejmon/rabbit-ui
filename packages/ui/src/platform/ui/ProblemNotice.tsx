import type { ApiProblem } from '@rabbit-ui/core/platform/api-problem.dto';
import { Notice } from './Notice';
import type { JSX } from 'react';

/** What to check for each kind of failure – shown under the message. */
const HINTS: Partial<Record<ApiProblem['error'], string>> = {
  unauthorized: 'Check the username and password of this connection.',
  forbidden:
    'The broker user is missing a tag or vhost permission. Ask an administrator or use another user.',
  network:
    'Check the management URL and port (default 15672) and that rabbitmq_management is enabled.',
  tls: 'Check the CA certificate, or enable "Skip certificate verification" for a development broker.',
  timeout: 'The broker did not answer in time. It may be overloaded or behind a firewall.',
  invalid_response:
    'The URL answered, but not like the RabbitMQ management API. Check the path prefix.',
};

export function ProblemNotice({
  problem,
  title,
}: {
  problem: ApiProblem;
  title?: string;
}): JSX.Element {
  const hint = HINTS[problem.error];
  const technical = [
    problem.error,
    problem.upstreamStatus && `HTTP ${problem.upstreamStatus}`,
    problem.brokerReason,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Notice tone="err" title={title ?? problem.message}>
      {title && <span>{problem.message}</span>}
      {hint && <span>{hint}</span>}
      <code className="text-3">{technical}</code>
    </Notice>
  );
}
