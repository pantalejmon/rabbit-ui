// Renders build/icon.svg to build/icon.png, from which electron-builder makes the .icns and
// .ico. Run after changing the SVG: `node scripts/render-icon.mjs` (needs a Chromium for
// Playwright; the committed PNG is what packaging uses).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const ICON_PX = 1024;
const svg = readFileSync(new URL('../build/icon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const page = await browser.newPage({ viewport: { width: ICON_PX, height: ICON_PX } });
await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
await page.locator('svg').screenshot({
  path: new URL('../build/icon.png', import.meta.url).pathname,
  omitBackground: true,
});
await browser.close();
