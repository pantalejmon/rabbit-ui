#!/usr/bin/env node
// Records docs/images/flow.gif, the README's walkthrough: overview → topology → a queue selected →
// routing simulator → command palette. Needs `pnpm broker:up`, the built server on :15680
// (`node apps/server/dist/main.js --config dev/rabbit-ui.config.yaml`), ffmpeg and Playwright with
// Chromium (`npm i -g playwright && npx playwright install chromium`).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');

const BASE_URL = process.env.RABBIT_UI_URL ?? 'http://localhost:15680';
const OUTPUT = new URL('../docs/images/flow.gif', import.meta.url).pathname;
const VIEWPORT = { width: 1280, height: 800 };
const GIF_FPS = 10;
const GIF_COLOURS = 96;
const CURSOR_GLIDE_STEPS = 25;
const TYPING_DELAY_MS = 110;

/* global window, document -- drawCursor runs in the page, not in Node */
// Playwright's video has no mouse pointer, so the page draws one that follows the real mouse.
function drawCursor() {
  window.addEventListener('DOMContentLoaded', () => {
    const cursor = document.createElement('div');
    cursor.style.cssText =
      'position:fixed;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;' +
      'background:rgba(255,255,255,.85);border:2px solid #222;z-index:2147483647;pointer-events:none;' +
      'transition:transform .12s;box-shadow:0 1px 4px rgba(0,0,0,.5)';
    document.body.appendChild(cursor);
    const follow = (event) => {
      cursor.style.left = `${event.clientX}px`;
      cursor.style.top = `${event.clientY}px`;
    };
    document.addEventListener('mousemove', follow, true);
    document.addEventListener('mousedown', () => (cursor.style.transform = 'scale(.7)'), true);
    document.addEventListener('mouseup', () => (cursor.style.transform = 'scale(1)'), true);
  });
}

async function record(videoDir) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    colorScheme: 'dark',
    recordVideo: { dir: videoDir, size: VIEWPORT },
  });
  await context.addInitScript(() =>
    localStorage.setItem('rabbit-ui.theme', JSON.stringify('dark')),
  );
  await context.addInitScript(drawCursor);
  const page = await context.newPage();
  const videoStart = Date.now();
  page.on('pageerror', (error) => console.error('page error:', error.message));

  const pause = (ms) => page.waitForTimeout(ms);
  const glideTo = async (locator) => {
    const box = await locator.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: CURSOR_GLIDE_STEPS,
    });
  };
  const clickOn = async (locator) => {
    await glideTo(locator);
    await pause(200);
    await page.mouse.down();
    await page.mouse.up();
  };

  await page.goto(`${BASE_URL}/c/local-a/overview`);
  await page.locator('.attention-list__row').first().waitFor({ timeout: 20_000 });
  await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
  await pause(2500);
  // The video starts with a blank page; the GIF starts here, on a loaded overview.
  const trimStartSeconds = (Date.now() - videoStart) / 1000;
  await pause(2200);

  await clickOn(page.getByRole('link', { name: 'Topology' }).first());
  await page.locator('.react-flow__node').first().waitFor();
  await pause(4000);
  await clickOn(page.locator('.react-flow__node', { hasText: 'orders.created' }).first());
  await pause(3500);
  await page.keyboard.press('Escape');
  await pause(700);

  await clickOn(page.getByRole('button', { name: 'Simulate' }));
  await pause(700);
  const exchange = page.locator('.topo__panel select').first();
  await glideTo(exchange);
  const ordersValue = await exchange
    .locator('option')
    .evaluateAll(
      (options) => options.find((option) => /^orders\b/.test(option.textContent.trim()))?.value,
    );
  await exchange.selectOption(ordersValue);
  await pause(600);
  const routingKey = page.getByLabel(/routing key/i).first();
  await clickOn(routingKey);
  await routingKey.pressSequentially('order.created', { delay: TYPING_DELAY_MS });
  await pause(3500);
  await page.keyboard.press('Escape');
  await pause(600);

  await page.keyboard.press('Control+k');
  await pause(500);
  await page.keyboard.type('pay', { delay: 160 });
  await pause(1300);
  await page.keyboard.press('Enter');
  await pause(3500);
  const trimEndSeconds = (Date.now() - videoStart) / 1000;

  await context.close();
  await browser.close();
  return { trimStartSeconds, trimEndSeconds };
}

const videoDir = mkdtempSync(join(tmpdir(), 'rabbit-ui-flow-'));
try {
  const { trimStartSeconds, trimEndSeconds } = await record(videoDir);
  const video = join(videoDir, readdirSync(videoDir)[0]);
  const filters =
    `fps=${GIF_FPS},scale=${VIEWPORT.width}:-1:flags=lanczos,split[frames][again];` +
    `[frames]palettegen=max_colors=${GIF_COLOURS}:stats_mode=diff[palette];` +
    '[again][palette]paletteuse=dither=none:diff_mode=rectangle';
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-ss',
    String(trimStartSeconds),
    '-to',
    String(trimEndSeconds),
    '-i',
    video,
    '-vf',
    filters,
    OUTPUT,
  ]);
  console.log(`wrote ${OUTPUT}`);
} finally {
  rmSync(videoDir, { recursive: true, force: true });
}
