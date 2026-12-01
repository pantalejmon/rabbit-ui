import type { EnvironmentTag } from '@rabbit-ui/core';

export const ENVIRONMENTS: EnvironmentTag[] = ['dev', 'test', 'staging', 'prod', 'other'];

export function envColor(env: EnvironmentTag | undefined, custom?: string): string {
  return custom ?? `var(--env-${env ?? 'other'})`;
}

export const GITHUB = 'https://github.com/pantalejmon/rabbit-ui';
export const issueUrl = (n: number) => `${GITHUB}/issues/${n}`;
