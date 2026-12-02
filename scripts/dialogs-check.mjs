// Opens the laptop's dialogs, menus and panels one by one and screenshots each (in /tmp/canvas-dialogs-check), failing on console errors.
// Run with the dev server up (`npm run dev`):  node scripts/dialogs-check.mjs   Then read the screenshots.
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = process.env.APP_URL ?? 'http://localhost:1420';
const OUT = join(tmpdir(), 'canvas-dialogs-check');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
function findChromium() {
  if (process.env.PLAYWRIGHT_CHROMIUM) return process.env.PLAYWRIGHT_CHROMIUM;
  const root = join(homedir(), '.cache', 'ms-playwright');
  for (const d of readdirSync(root).filter((n) => /^chromium-\d+$/.test(n)).sort().reverse())
    for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) if (existsSync(join(root, d, sub))) return join(root, d, sub);
}
const browser = await chromium.launch({ executablePath: findChromium(), args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
const errors = [];
page.on('console', (m) => (m.type() === 'error' && !/esm\.sh|font|Fullscreen/i.test(m.text()) ? errors.push(m.text().slice(0, 200)) : 0));
page.on('pageerror', (e) => errors.push(`exception: ${e.message}`));
let n = 0;
const shot = async (name) => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(OUT, `${String(++n).padStart(2, '0')}-${name}.png`) });
};
const skipped = [];
const step = async (name, fn) => {
  try {
    await fn();
    await shot(name);
  } catch (e) {
    skipped.push(`${name}: ${String(e).split('\n')[0].slice(0, 120)}`);
  }
};
const close = async () => {
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
};

await page.goto(URL);
await page.waitForSelector('.sidebar');
await page.click('text=Open an example page');
await page.waitForSelector('.world');
await page.waitForTimeout(500);
await step('page-canvas-menu', async () => { await page.mouse.click(1100, 700, { button: 'right' }); await page.waitForSelector('.menu'); });
await close();
await step('page-box-menu', async () => { await page.click('.b-text'); await page.keyboard.press('Escape'); await page.mouse.click(300, 215, { button: 'right' }); await page.waitForSelector('.menu'); });
await close();
await step('shortcuts-sheet', async () => { await page.mouse.click(1100, 700); await page.keyboard.press('?'); await page.waitForSelector('.dialog.shortcuts'); });
await close();
await step('command-palette', async () => { await page.keyboard.press('Control+p'); await page.waitForSelector('.palette'); });
await close();
await step('slash-menu', async () => { await page.mouse.move(900, 650); await page.keyboard.press('/'); await page.waitForSelector('.slash, .menu, [role=listbox]'); });
await close();
await step('outline-panel', async () => { await page.click('.ed-outline'); await page.waitForSelector('.outline, [aria-label*="utline"]'); });
await close();
await step('history-panel', async () => { await page.click('.ed-history'); await page.waitForTimeout(400); });
await close();
await step('export-menu', async () => { await page.click('.ed-export'); await page.waitForSelector('.menu'); });
await close();
await step('page-menu', async () => { await page.click('.ed-pagemenu'); await page.waitForSelector('.menu'); });
await close();
await step('tidy-dialog', async () => { await page.click('.ed-pagemenu'); await page.click('.menu-item:has-text("Tidy layout")'); await page.waitForSelector('.dialog'); });
await close();
await step('link-dialog', async () => { await page.click('.b-text'); await page.keyboard.press('Escape'); await page.mouse.click(300, 215, { button: 'right' }); await page.click('.menu-item:has-text("Links")'); await page.waitForSelector('.dialog'); });
await close();
await step('add-picture-menu-tools', async () => { await page.click('.tools .tool:has-text("Table")'); await page.waitForTimeout(200); });
await page.goto(URL + '#/');
await page.waitForSelector('.sidebar');
await step('new-menu', async () => { await page.click('.side-new'); await page.waitForSelector('.menu'); });
await close();
await step('new-page-template-picker', async () => { await page.click('.new-page-btn .split-main'); await page.waitForSelector('.picker'); });
await close();
await step('workspace-menu', async () => { await page.click('.ws-side'); await page.waitForSelector('.menu'); });
await close();
await step('page-card-menu', async () => { await page.hover('.card'); await page.click('.card [aria-label^="Options for"]'); await page.waitForSelector('.menu'); });
await close();
await step('select-bar', async () => { await page.click('.lib-head >> text=Select'); await page.click('.card'); await page.waitForSelector('.select-bar'); });
await page.click('.select-bar button:has-text("Cancel")').catch(() => {});
await step('sync-panel', async () => { await page.click('.side-sync .sync-btn'); await page.waitForTimeout(300); });
await close();
for (const tab of ['General', 'Profile', 'Appearance', 'Editor', 'Features', 'Sync', 'Desktop', 'Add-ons', 'Data', 'About']) {
  await step(`settings-${tab.toLowerCase()}`, async () => {
    if (!(await page.locator('.dialog:has-text("Settings")').count())) await page.click('.side-settings');
    await page.click(`[role=tab]:has-text("${tab}")`);
  });
}
await close();
await step('find-everywhere', async () => { await page.keyboard.press('Control+k'); await page.waitForSelector('.palette'); await page.keyboard.type('canvas'); });
await close();
await step('trash-screen', async () => { await page.click('.sidebar >> text=Trash'); await page.waitForTimeout(300); });
await step('templates-screen', async () => { await page.click('.sidebar >> text=Templates'); await page.waitForTimeout(300); });
await step('archive-screen', async () => { await page.click('.sidebar >> text=Archive'); await page.waitForTimeout(300); });
console.log(`${n} screenshots in ${OUT}`);
if (skipped.length) console.log('could not open:\n  ' + skipped.join('\n  '));
console.log(errors.length ? `CONSOLE ERRORS: ${errors.join(' | ')}` : 'No console errors.');
await browser.close();
process.exit(errors.length ? 1 : 0);
