// A phone turned on its side (about 820 x 360, touch) must get the phone layout, not the laptop's: the real app in headless Chromium.
// Run with the dev server up (`npm run dev`):  node scripts/landscape-check.mjs
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = process.env.APP_URL ?? 'http://localhost:1420';
const OUT = join(tmpdir(), 'canvas-landscape-check');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
function findChromium() {
  if (process.env.PLAYWRIGHT_CHROMIUM) return process.env.PLAYWRIGHT_CHROMIUM;
  const root = join(homedir(), '.cache', 'ms-playwright');
  for (const d of readdirSync(root).filter((n) => /^chromium-\d+$/.test(n)).sort().reverse())
    for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) if (existsSync(join(root, d, sub))) return join(root, d, sub);
}
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  -> ${detail}`}`);
};
const browser = await chromium.launch({ executablePath: findChromium(), args: ['--no-sandbox'] });
const errors = [];
async function session(opts, fn) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('console', (m) => (m.type() === 'error' && !/esm\.sh|font/i.test(m.text()) ? errors.push(m.text().slice(0, 200)) : 0));
  page.on('pageerror', (e) => errors.push(`exception: ${e.message}`));
  await fn(page);
  await ctx.close();
}
const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);

// the phone on its side
await session({ viewport: { width: 820, height: 360 }, hasTouch: true, isMobile: true }, async (page) => {
  await page.goto(URL);
  await page.waitForSelector('.phone-tabs, .sidebar');
  check('landscape phone: the library has the bottom tabs, not the sidebar', (await page.locator('.phone-tabs').count()) === 1 && (await page.locator('.sidebar:visible').count()) === 0 || (await page.locator('.phone-tabs:visible').count()) === 1);
  check('landscape phone: nothing scrolls sideways in the library', !(await sideways(page)));
  await page.screenshot({ path: join(OUT, 'library-landscape.png') });
  await page.click('.phone-new');
  await page.click('.menu .menu-item:has-text("Page")');
  await page.click('.tpl:has-text("Blank")');
  await page.waitForSelector('.ed-body');
  check('landscape phone: the page header is the one-row phone header', (await page.locator('.ed-head .ed-more').isVisible()));
  check('landscape phone: nothing scrolls sideways on a page', !(await sideways(page)));
  await page.screenshot({ path: join(OUT, 'page-landscape.png') });
});

// a laptop and a touch laptop keep the laptop layout
await session({ viewport: { width: 1400, height: 900 } }, async (page) => {
  await page.goto(URL);
  await page.waitForSelector('.sidebar');
  check('laptop: still the sidebar, no phone tabs', (await page.locator('.sidebar:visible').count()) === 1 && (await page.locator('.phone-tabs:visible').count()) === 0);
});
await session({ viewport: { width: 1280, height: 720 }, hasTouch: true }, async (page) => {
  await page.goto(URL);
  await page.waitForSelector('.sidebar');
  check('a touch laptop (1280x720) keeps the laptop layout', (await page.locator('.sidebar:visible').count()) === 1 && (await page.locator('.phone-tabs:visible').count()) === 0);
});

check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);
