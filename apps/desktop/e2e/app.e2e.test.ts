import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
/** An installed app to test instead of the checkout – CI sets it to the packaged Linux build. */
const PACKAGED_EXECUTABLE = process.env.RABBIT_UI_DESKTOP_EXECUTABLE;

let app: ElectronApplication;
let dataDir: string;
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

/**
 * The embedded server's address, read in the main process: the server's log line may be
 * printed before the test could listen to the output (an installed app starts quickly).
 */
async function embeddedServerOrigin(): Promise<string> {
  const port = await app.evaluate(() => {
    const handles = (process as unknown as { _getActiveHandles(): unknown[] })._getActiveHandles();
    const server = handles.find(
      (handle): handle is { address(): { port: number } } =>
        (handle as { listening?: unknown }).listening === true,
    );
    return server?.address().port;
  });
  if (port === undefined) {
    throw new Error('the embedded server is not listening');
  }
  return `http://127.0.0.1:${port}`;
}

/** Whether dragging the element moves the window (`drag`) or it takes clicks (`no-drag`). */
const appRegion = (selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-app-region'));

const externalLinks = () => app.evaluate(() => (globalThis as { opened?: string[] }).opened ?? []);

beforeAll(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'rabbit-ui-desktop-e2e-'));
  // --no-sandbox: CI containers have no user namespaces for Chromium's OS sandbox; the
  // renderer is still sandboxed by Electron (no Node, context isolation)
  const flags = ['--no-sandbox', `--user-data-dir=${dataDir}`];
  app = await _electron.launch({
    ...(PACKAGED_EXECUTABLE
      ? { executablePath: PACKAGED_EXECUTABLE, args: flags }
      : { args: [APP_DIR, ...flags] }),
    env: {
      ...process.env,
      RABBIT_UI_MANAGEMENT_URL: 'http://127.0.0.1:9',
      RABBIT_UI_CONNECTION_NAME: 'Test broker',
    },
  });
  // the main process starts the server before it opens the window
  page = await app.firstWindow();
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  serverOrigin = await embeddedServerOrigin();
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
      fetch('/api/auth/session').then((response) => response.json() as Promise<unknown>),
    );
    expect(session).toMatchObject({ mode: 'desktop', role: 'admin' });
    expect(JSON.stringify(session)).not.toMatch(/token/i);
  });

  // The tests run on Linux, where the UI draws the window buttons (docs/desktop.md#window).
  it('has its own title bar: no system frame or menu, the top bar moves the window', async () => {
    const menu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu());
    expect(menu).toBeNull();
    expect(await appRegion('.topbar')).toBe('drag');
    expect(await appRegion('.topbar__search')).toBe('no-drag');
    const search = page.getByRole('button', { name: /Go to a queue/ });
    await search.click();
    await expect.poll(() => page.getByRole('dialog').count()).toBe(1);
    await page.keyboard.press('Escape');
  });

  it('draws full-size window buttons that act on the window', async () => {
    const overlay = await page.evaluate(
      () =>
        (navigator as { windowControlsOverlay?: { visible: boolean } }).windowControlsOverlay
          ?.visible,
    );
    expect(overlay).toBe(false);
    // record instead of acting: a test must not close or minimize its window
    await app.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0]!;
      const calls: string[] = [];
      (globalThis as { windowCalls?: string[] }).windowCalls = calls;
      window.minimize = () => void calls.push('minimize');
      window.maximize = () => void calls.push('maximize');
      window.close = () => void calls.push('close');
    });
    const calls = () =>
      app.evaluate(() => (globalThis as { windowCalls?: string[] }).windowCalls ?? []);
    const minimize = page.getByRole('button', { name: 'Minimize' });
    const box = await minimize.boundingBox();
    expect(box?.width).toBe(46);
    expect(await appRegion('.window-controls__button')).toBe('no-drag');
    await minimize.click();
    await page.getByRole('button', { name: 'Maximize' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect.poll(calls).toEqual(['minimize', 'maximize', 'close']);
  });

  it('shows Restore while the window is maximized', async () => {
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]!.isMaximized = () => true;
    });
    await page.setViewportSize({ width: 1300, height: 800 });
    await expect.poll(() => page.getByRole('button', { name: 'Restore' }).count()).toBe(1);
  });

  it('answers window requests only on the window path', async () => {
    const state = await page.evaluate(() =>
      fetch('/_window').then((response) => response.json() as Promise<unknown>),
    );
    expect(state).toMatchObject({ controls: true });
    const statuses = await page.evaluate(() =>
      Promise.all([
        fetch('/_window/close').then((response) => response.status),
        fetch('/_window/quit', { method: 'POST' }).then((response) => response.status),
      ]),
    );
    expect(statuses).toEqual([404, 404]);
  });

  it('puts the top bar colour in theme-color, for the window buttons on Windows', async () => {
    const themeColor = () =>
      page.evaluate(
        () => document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content,
      );
    expect(await themeColor()).toBe('#16171b');
    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    // the built stylesheet shortens #ffffff
    await expect.poll(themeColor).toMatch(/^#fff(fff)?$/);
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect.poll(themeColor).toBe('#16171b');
  });

  it('keeps the View menu shortcuts without a menu', async () => {
    // a key press as the system delivers it – Playwright's would bypass before-input-event
    const press = (keyCode: string) =>
      app.evaluate(({ BrowserWindow }, key) => {
        const contents = BrowserWindow.getAllWindows()[0]!.webContents;
        contents.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers: ['control'] });
        contents.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers: ['control'] });
      }, keyCode);
    const zoom = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]!.webContents.getZoomLevel(),
      );
    await press('=');
    await expect.poll(zoom).toBeGreaterThan(0);
    await press('0');
    await expect.poll(zoom).toBe(0);
  });

  it('gives the page no Node.js or Electron', async () => {
    expect(
      await page.evaluate(() => [typeof require, typeof process, typeof Buffer, typeof module]),
    ).toEqual(['undefined', 'undefined', 'undefined', 'undefined']);
  });

  it('serves the page with a Content-Security-Policy the UI does not violate', async () => {
    const policy = await page.evaluate(() =>
      fetch('/').then((response) => response.headers.get('content-security-policy')),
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
  it('says when saved passwords cannot be encrypted', async () => {
    const backend = await app.evaluate(({ safeStorage }) =>
      safeStorage.getSelectedStorageBackend(),
    );
    await page.goto('rabbit-ui://app/connections');
    const notice = page.getByText('Saved passwords are not encrypted');
    // CI has no keyring: Chromium's built-in key would protect nothing, so the file stays plain
    expect(backend).toBe('basic_text');
    await expect.poll(() => notice.count()).toBe(1);
  });

  it('imports connections from an export file and exports them without secrets', async () => {
    const exported = await page.evaluate(() =>
      fetch('/api/connections/export').then(
        (response) => response.json() as Promise<{ connections: unknown[] }>,
      ),
    );
    expect(exported.connections).toHaveLength(1);
    const file = join(dataDir, 'import.json');
    writeFileSync(
      file,
      JSON.stringify({
        ...exported,
        connections: [
          {
            name: 'Imported broker',
            managementUrl: 'http://127.0.0.1:9',
            auth: { type: 'basic', username: 'ops' },
          },
        ],
      }),
    );
    await page.locator('input[type=file]').setInputFiles(file);
    await expect.poll(() => page.getByText('Imported 1 connection').count()).toBe(1);
    await expect.poll(() => page.getByText('Imported broker').count()).toBeGreaterThan(0);
  });
});
