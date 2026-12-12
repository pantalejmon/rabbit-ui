import { describe, expect, it } from 'vitest';
import { externalUrl, isAppUrl, serverUrl } from '../src/navigation.logic.js';

const SERVER = 'http://127.0.0.1:40123';

describe('isAppUrl', () => {
  it('accepts pages of the app only', () => {
    expect(isAppUrl('rabbit-ui://app/')).toBe(true);
    expect(isAppUrl('rabbit-ui://app/c/local/topology?vhost=%2F')).toBe(true);
    expect(isAppUrl('rabbit-ui://other/')).toBe(false);
    expect(isAppUrl('http://127.0.0.1:40123/')).toBe(false);
    expect(isAppUrl('https://app/')).toBe(false);
    expect(isAppUrl('file:///etc/passwd')).toBe(false);
    expect(isAppUrl('not a url')).toBe(false);
  });
});

describe('externalUrl', () => {
  it('lets web and mail links leave for the system browser', () => {
    expect(externalUrl('https://github.com/pantalejmon/rabbit-ui')).toBe(
      'https://github.com/pantalejmon/rabbit-ui',
    );
    expect(externalUrl('http://localhost:15672/')).toBe('http://localhost:15672/');
    expect(externalUrl('mailto:ops@example.com')).toBe('mailto:ops@example.com');
  });

  it('keeps everything that could run something on this machine', () => {
    for (const url of [
      'file:///Applications/Calculator.app',
      'smb://server/share',
      'javascript:alert(1)',
      'rabbit-ui://app/',
      'ms-msdt:/id',
      '',
      'not a url',
    ]) {
      expect(externalUrl(url), url).toBeUndefined();
    }
  });
});

describe('serverUrl', () => {
  it('maps the app path and query onto the embedded server', () => {
    expect(serverUrl('rabbit-ui://app/', SERVER)).toBe(`${SERVER}/`);
    expect(serverUrl('rabbit-ui://app/api/connections/a/topology?vhost=%2F', SERVER)).toBe(
      `${SERVER}/api/connections/a/topology?vhost=%2F`,
    );
  });

  it('never leaves the embedded server', () => {
    const target = serverUrl('rabbit-ui://app//evil.example/x', SERVER);
    expect(new URL(target!).host).toBe('127.0.0.1:40123');
    expect(new URL(serverUrl('rabbit-ui://app/a/../../../x', SERVER)!).host).toBe(
      '127.0.0.1:40123',
    );
  });

  it('answers nothing for other hosts and schemes', () => {
    expect(serverUrl('rabbit-ui://evil/', SERVER)).toBeUndefined();
    expect(serverUrl('https://app/', SERVER)).toBeUndefined();
  });
});
