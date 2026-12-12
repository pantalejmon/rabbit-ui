import type { TestConnectionResult } from '@rabbit-ui/core/connections/contract.dto';
import { CapabilityList } from '@platform/connections/CapabilityList';
import { Notice } from '@platform/ui/Notice';
import { Panel } from '@platform/ui/Panel';
import { ProblemNotice } from '@platform/ui/ProblemNotice';
import type { JSX } from 'react';

export function ConnectionTestResult({ result }: { result: TestConnectionResult }): JSX.Element {
  if (!result.ok) {
    return (
      <ProblemNotice
        title={`Connection failed after ${result.latencyMs} ms`}
        problem={result.problem}
      />
    );
  }
  const { broker, user } = result.capabilities;
  return (
    <>
      <Notice tone="ok" title={`Connected in ${result.latencyMs} ms`}>
        {broker.product} {broker.version} on {broker.clusterName}, signed in as {user.name} (
        {user.tags.join(', ') || 'no tags'})
      </Notice>
      <Panel title="What this user can do" flush>
        <CapabilityList caps={result.capabilities} />
      </Panel>
    </>
  );
}
