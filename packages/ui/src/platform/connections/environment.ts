import type { EnvironmentTag } from '@rabbit-ui/core/connections/contract.dto';

export const ENVIRONMENTS: EnvironmentTag[] = ['dev', 'test', 'staging', 'prod', 'other'];

/** CSS colour of an environment (or the connection's custom colour). */
export function envColor(env: EnvironmentTag | undefined, custom?: string): string {
  return custom ?? `var(--env-${env ?? 'other'})`;
}

/** Environments that get a coloured band along the top edge – the ones where a mistake hurts. */
export function isGuardedEnvironment(env: EnvironmentTag | undefined): boolean {
  return env === 'prod' || env === 'staging';
}

export const ENVIRONMENT_LABEL: Record<EnvironmentTag, string> = {
  dev: 'Development',
  test: 'Test',
  staging: 'Staging',
  prod: 'Production',
  other: 'Other',
};
