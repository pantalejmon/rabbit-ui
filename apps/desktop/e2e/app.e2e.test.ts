import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const LISTENING = /Server listening at (http:\/\/127\.0\.0\.1:\d+)/;

let app: ElectronApplication;
let page: Page;
let serverOrigin: string;
const consoleErrors: string[] = [];

/** Collects the URLs the app hands to the system browser instead of opening them. */
async function captureExternalLinks(): Promise<void> {
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    (globalThis as { opened?: string[] }).opened = opened;
    shell.openExternal = async (url: string) => void opened.push(url);
  });
}

const externalLinks = () => app.evaluate(() => (globalThis as { opened?: string[] }).opened ?? []);

beforeAll(async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'rabbit-ui-desktop-e2e-'));
  app = await _electron.launch({
    // --no-sandbox: CI containers have no user namespaces for Chromium's OS sandbox; the
    // renderer is still sandboxed by Electron (no Node, context isolation)
    args: [APP_DIR, '--no-sandbox', `--user-data-dir=${dataDir}`],
    env: {
      ...process.env,
      RABBIT_UI_MANAGEMENT_URL: 'http://127.0.0.1:9',
      RABBIT_UI_CONNECTION_NAME: 'Test broker',
    },
  });
  const listening = new Promise<string>((resolve) => {
    let output = '';
    app.process().stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      const match = LISTENING.exec(output);
      if (match) {
        resolve(match[1]!);
      }
    });
  });
  page = await app.firstWindow();
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  serverOrigin = await listening;
  await captureExternalLinks();
});

afterAll(async () => {
  await app?.close();
});

describe('desktop app', () => {
  it('shows the UI from its own origin, signed in', async () => {
    expect(page.url()).toMatch(/^rabbit-ui:\/\/app\//);
    expect(await page.title()).toBe('rabbit-ui');
    await expect.poll(() => page.getByText('Test broker').count()).toBeGreaterThan(0);
    const session = await page.evaluate(() =>
      fetch('/api/auth/session').then((r) => r.json() as Promise<unknown>),
    );
    expect(session).toMatchObject({ mode: 'desktop', role: 'admin' });
    expect(JSON.stringify(session)).not.toMatch(/token/i);
  });

  it('gives the page no Node.js or Electron', async () => {
    expect(
      await page.evaluate(() => [typeof require, typeof process, typeof Buffer, typeof module]),
    ).toEqual(['undefined', 'undefined', 'undefined', 'undefined']);
  });

  it('serves the page with a Content-Security-Policy the UI does not violate', async () => {
    const policy = await page.evaluate(() =>
      fetch('/').then((r) => r.headers.get('content-security-policy')),
    );
    expect(policy).toContain("script-src 'self'");
    expect(consoleErrors).not.toContainEqual(expect.stringContaining('Content Security Policy'));
  });

  it('refuses to run injected inline scripts', async () => {
    const ran = await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'window.inlineRan = true';
      document.head.append(script);
      return (window as { inlineRan?: boolean }).inlineRan === true;
    });
    expect(ran).toBe(false);
  });

  it('refuses every caller but the window', async () => {
    const meta = await fetch(`${serverOrigin}/api/meta`);
    expect(meta.status).toBe(200);
    const connections = await fetch(`${serverOrigin}/api/connections`);
    expect(connections.status).toBe(401);
  });

  it('opens links to other sites in the system browser, never in the app', async () => {
    const opened = await page.evaluate(() => window.open('https://example.com/docs') === null);
    expect(opened).toBe(true);
    await page.evaluate(() => {
      window.location.href = 'https://example.com/away';
    });
    await expect
      .poll(externalLinks)
      .toEqual(['https://example.com/docs', 'https://example.com/away']);
    expect(page.url()).toMatch(/^rabbit-ui:\/\/app\//);
    expect(app.windows()).toHaveLength(1);
  });

  it('opens nothing for links the system must not follow', async () => {
    await page.evaluate(() => window.open('file:///etc/passwd'));
    await page.evaluate(() => {
      window.location.href = 'file:///etc/passwd';
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await externalLinks()).not.toContainEqual(expect.stringContaining('file:'));
    expect(page.url()).toMatch(/^rabbit-ui:\/\/app\//);
  });
});
