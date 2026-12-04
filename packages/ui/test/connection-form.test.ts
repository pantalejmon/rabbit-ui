import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract';
import { describe, expect, it } from 'vitest';
import {
  connectionForm,
  connectionInput,
  urlList,
} from '../src/modules/connections/connection-form.js';

describe('urlList', () => {
  it('is empty for an empty or blank field', () => {
    expect(urlList('')).toEqual([]);
    expect(urlList('  \n ')).toEqual([]);
  });

  it('splits one URL per line, by commas or by spaces, ignoring blank entries', () => {
    expect(urlList('http://a:15692\n\nhttp://b:15692, http://c:15692 ,http://d:15692')).toEqual([
      'http://a:15692',
      'http://b:15692',
      'http://c:15692',
      'http://d:15692',
    ]);
  });
});

describe('connection form', () => {
  it('shows the Prometheus URLs one per line and sends them back as a list', () => {
    const existing = {
      id: 'prod',
      name: 'Prod',
      managementUrl: 'http://mq:15672',
      prometheusUrls: ['http://mq-1:15692', 'http://mq-2:15692'],
      environment: 'prod',
      readOnly: false,
      source: 'user',
      auth: { type: 'none' },
    } satisfies ConnectionSummary;
    const form = connectionForm(existing);
    expect(form.prometheusUrls).toBe('http://mq-1:15692\nhttp://mq-2:15692');
    expect(connectionInput(form, 'prod').prometheusUrls).toEqual(existing.prometheusUrls);
  });

  it('sends an empty list when the field is cleared, so the server drops the URLs', () => {
    const form = { ...connectionForm(undefined), prometheusUrls: '' };
    expect(connectionInput(form, undefined).prometheusUrls).toEqual([]);
  });
});
