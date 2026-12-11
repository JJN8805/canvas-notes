// What a first-time user needs, in the real app (headless Chromium): jot a note without choosing anything, find it again by any word in it
// (even misspelt), do things from the same search box, and step back to where you were.
// Run with the dev server up (`npm run dev`):  node scripts/newcomer-check.mjs
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = process.env.APP_URL ?? 'http://localhost:1420';
const phone = process.env.PHONE === '1';
const OUT = join(tmpdir(), phone ? 'canvas-newcomer-phone' : 'canvas-newcomer');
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
const ctx = await browser.newContext(phone ? { viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true } : { viewport: { width: 1400, height: 860 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => (m.type() === 'error' && !/esm\.sh|font/i.test(m.text()) ? errors.push(m.text().slice(0, 200)) : 0));
page.on('pageerror', (e) => errors.push(`exception: ${e.message}`));
const shot = async (n) => { await page.waitForTimeout(400); await page.screenshot({ path: join(OUT, n + '.png') }); };
const search = async (text) => {
  if (phone) {
    if (await page.locator('.phone-tabs').count()) {
      await page.click('.phone-tab:has-text("More")');
      await page.click('.phone-sheet .side-search');
    } else {
      // from inside a page: the ⋯ menu has Search
      await page.click('.ed-more');
      await page.click('.ed-head.more .ed-phoneonly:has-text("Search")');
    }
  } else await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette input');
  await page.fill('.palette input', text);
  await page.waitForTimeout(250);
};
const rows = () => page.locator('.palette-row').allInnerTexts();

await page.goto(URL);
await page.waitForSelector('.sidebar, .phone-tabs');
await shot('1-first-open');
check('the first screen offers a quick note', (await page.locator('.empty button:has-text("Quick note")').count()) === 1);

await page.click('.empty button:has-text("Quick note")');
await page.waitForSelector('.dialog input');
await shot('2-quick-note');
await page.keyboard.type('Book the flights to Lisbon before Friday');
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
check('writing it asks for nothing else: it lands in an Inbox page', (await page.locator('.card-title:text-is("Inbox")').count()) === 1);

await search('lisbon');
let r = await rows();
check('search finds a word inside a note, and shows where', r[0]?.includes('Inbox') && r[0]?.includes('flights to Lisbon'), r.join(' | '));
await shot('3-search-word');
await page.fill('.palette input', 'lisbno');
await page.waitForTimeout(200);
r = await rows();
check('a typo still finds it', r[0]?.includes('Inbox'), r.join(' | '));
await page.fill('.palette input', 'sett');
await page.waitForTimeout(200);
check('the same box runs actions', (await rows()).some((x) => x.includes('Open settings')));
await page.fill('.palette input', 'Packing list');
await page.waitForTimeout(200);
check('and makes a new page from what was typed', (await rows()).some((x) => x.includes('New page called')));
await shot('4-search-make');
await page.click('.palette-row:has-text("New page called")');
await page.waitForSelector('.ed-body');
await page.waitForTimeout(400);
check('the new page has that name', (await page.locator('.ed-title').inputValue()) === 'Packing list');
await shot('5-new-page');

await search('lisbon');
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
check('Enter opens the page found', (await page.locator('.ed-title').inputValue()) === 'Inbox');
if (phone) {
  await page.waitForTimeout(600);
  const px = await page.locator('.world .block').first().evaluate((el) => el.getBoundingClientRect().width / el.offsetWidth);
  check('the note opens at a readable size on a phone (not shrunk to half)', px >= 0.9, `zoom ${px.toFixed(2)}`);
  await shot('6-note-readable');
  await page.click('.ed-more');
  await shot('6b-page-menu');
  check('the page menu keeps the title visible', await page.locator('.ed-title').evaluate((el) => el.getBoundingClientRect().width > 80));
  await page.click('.ed-more');
}
if (!phone) {
  await page.click('button[aria-label="Back to where you were"]');
  await page.waitForTimeout(500);
  check('Back returns to the page you were on', (await page.locator('.ed-title').inputValue()) === 'Packing list');
  await page.click('button[aria-label="Forward"]');
  await page.waitForTimeout(500);
  check('Forward goes there again', (await page.locator('.ed-title').inputValue()) === 'Inbox');
  await shot('6-back-forward');
}
await search('');
await shot('7-search-empty');
r = await rows();
check('before typing it shows recent pages and the common actions', r.some((x) => x.includes('Inbox')) && r.some((x) => x.includes('Quick note')) && r.some((x) => x.includes('New page')), r.join(' | '));

check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);
