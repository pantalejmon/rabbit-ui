import type { ConnectionSummary } from '@rabbit-ui/core/connections/contract.dto';
import { describe, expect, it } from 'vitest';
import {
  connectionForm,
  connectionInput,
  urlList,
} from '../src/modules/connections/connection-form.logic';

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
    const form = {
      ...connectionForm(undefined),
      statsSource: 'nodes' as const,
      prometheusUrls: '',
    };
    expect(connectionInput(form, undefined).prometheusUrls).toEqual([]);
  });

  it('opens on the stats source the connection has', () => {
    expect(connectionForm(undefined).statsSource).toBe('management');
    expect(connectionForm(SCRAPED).statsSource).toBe('server');
  });

  it('sends the Prometheus server without a secret unless one was typed', () => {
    const form = connectionForm(SCRAPED);
    expect(form).toMatchObject({ prometheusAuthType: 'basic', prometheusUsername: 'reader' });
    expect(connectionInput(form, 'scraped')).toMatchObject({
      prometheusUrls: [],
      prometheusServer: {
        url: 'http://prom:9090',
        selector: 'cluster="prod"',
        auth: { type: 'basic', username: 'reader' },
      },
    });
    expect(
      connectionInput({ ...form, prometheusSecret: 'new' }, 'scraped').prometheusServer?.auth,
    ).toEqual({ type: 'basic', username: 'reader', password: 'new' });
  });

  it('drops every Prometheus setting when the management API is chosen', () => {
    const form = { ...connectionForm(SCRAPED), statsSource: 'management' as const };
    const input = connectionInput(form, 'scraped');
    expect(input.prometheusUrls).toEqual([]);
    expect(input.prometheusServer).toBeUndefined();
  });
});

const SCRAPED = {
  id: 'scraped',
  name: 'Scraped',
  managementUrl: 'http://mq:15672',
  prometheusServer: {
    url: 'http://prom:9090',
    selector: 'cluster="prod"',
    auth: { type: 'basic', username: 'reader' },
  },
  environment: 'prod',
  readOnly: false,
  source: 'user',
  auth: { type: 'none' },
} satisfies ConnectionSummary;
