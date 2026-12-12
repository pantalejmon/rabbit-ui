import { describe, expect, it } from 'vitest';
import { effectiveTags, evaluateCapabilities } from '../src/capabilities/capabilities.logic.js';
import type { Overview } from '../src/management/resources.dto.js';

const overview: Overview = {
  rabbitmq_version: '4.1.0',
  management_version: '4.1.0',
  cluster_name: 'c',
  node: 'rabbit@a',
  rates_mode: 'basic',
  disable_stats: false,
};
const ALL = [
  'rabbitmq_management',
  'rabbitmq_shovel',
  'rabbitmq_shovel_management',
  'rabbitmq_event_exchange',
  'rabbitmq_federation_management',
  'rabbitmq_prometheus',
];

describe('effectiveTags', () => {
  it('expands the tag hierarchy', () => {
    expect([...effectiveTags(['administrator'])].sort()).toEqual([
      'administrator',
      'management',
      'monitoring',
      'policymaker',
    ]);
    expect(effectiveTags(['policymaker']).has('management')).toBe(true);
  });
});

describe('evaluateCapabilities', () => {
  it('administrator with all plugins gets everything', () => {
    const capabilities = evaluateCapabilities({
      overview,
      whoami: { name: 'a', tags: ['administrator'] },
      plugins: ALL,
    });
    const unavailable = Object.values(capabilities.features).filter(
      (feature) => feature.status !== 'available',
    );
    expect(unavailable).toEqual([]);
  });

  it('management-only user: no nodes, no shovel status, explains why', () => {
    const capabilities = evaluateCapabilities({
      overview,
      whoami: { name: 'dev', tags: 'management' },
      plugins: null,
      shovelProbe: 'unknown',
    });
    expect(capabilities.user.tags).toEqual(['management']);
    expect(capabilities.features['topology.read'].status).toBe('available');
    expect(capabilities.features.nodes.status).toBe('unavailable');
    expect(capabilities.features['shovels.status'].note).toMatch(/monitoring/);
    expect(capabilities.features.events.status).toBe('unknown');
  });

  it('missing plugin is reported as such', () => {
    const capabilities = evaluateCapabilities({
      overview,
      whoami: { name: 'a', tags: ['administrator'] },
      plugins: ['rabbitmq_management'],
    });
    expect(capabilities.features['shovels.manage']).toMatchObject({
      status: 'unavailable',
      note: 'Plugin rabbitmq_shovel is not enabled',
    });
  });

  it('detects disabled metrics collection', () => {
    const capabilities = evaluateCapabilities({
      overview: { ...overview, disable_stats: true },
      whoami: { name: 'a', tags: ['administrator'] },
      plugins: ALL,
    });
    expect(capabilities.features.messageRates.status).toBe('unavailable');
  });
});
