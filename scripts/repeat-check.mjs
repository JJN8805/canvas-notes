// A checklist that clears itself on a schedule, and reminders on items: the real app in headless Chromium.
// Run with the dev server up (`npm run dev`):  node scripts/repeat-check.mjs
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = process.env.APP_URL ?? 'http://localhost:1420';
const OUT = join(tmpdir(), process.env.PHONE === '1' ? 'canvas-repeat-check-phone' : 'canvas-repeat-check');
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
const phone = process.env.PHONE === '1';
const ctx = await browser.newContext(phone ? { viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true } : { viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => (m.type() === 'error' && !/esm\.sh|font/i.test(m.text()) ? errors.push(m.text().slice(0, 200)) : 0));
page.on('pageerror', (e) => errors.push(`exception: ${e.message}`));

await page.goto(URL);
await page.waitForSelector('.sidebar, .phone-tabs');
if (phone) {
  await page.click('.phone-new');
  await page.click('.menu .menu-item:has-text("Page")');
} else {
  await page.click('.sidebar >> text=All pages');
  await page.click('button:has-text("New page")');
}
await page.click('.tpl:has-text("Blank")');
await page.waitForSelector('.ed-body');
await page.locator('input[aria-label="Page title"], .ed-title').first().fill('Habits');
await page.click('.tools .tool:has-text("List")');
await page.waitForTimeout(300);
await page.keyboard.type('Water');
await page.keyboard.press('Enter');
await page.keyboard.type('Walk');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

const box = page.locator('.world > .block').first();
await box.hover({ force: true });
if (phone) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); await box.click({ position: { x: 4, y: 4 }, force: true }); await page.waitForTimeout(300); await page.screenshot({ path: join(OUT, 'sel-phone.png') }); }
// the box's own bar on a laptop; the docked strip at the bottom on a phone
const bar = phone ? page.locator('.touch-dock .bar') : box;
await bar.locator('button[aria-label="Clear this list on a schedule"]').click({ force: true });
await page.waitForSelector('.menu');
check('the menu offers every day, week, month and N days', (await page.locator('.menu >> text=/Every (day|week|month)|Every N days/').count()) === 4);
await page.screenshot({ path: join(OUT, 'menu.png') });
await page.click('.menu >> text=Every day');
await page.waitForSelector('.dialog input, [role=dialog] input');
await page.keyboard.press('Control+a');
await page.keyboard.type('05:30');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
await box.hover({ force: true });
check('the bar now says it repeats', (await bar.locator('button[aria-label="Clear this list on a schedule"]').getAttribute('title')).includes('every day at 05:30'));
check('a list that clears itself has no "Clear done" (it would delete the items it repeats)', (await bar.locator('button[aria-label="Clear completed"]').count()) === 0);
check('an attendance button appears for it', (await bar.locator('button[aria-label="Open the attendance page"]').count()) === 1);

// a reminder
const item = box.locator('.ci').first();
await item.hover();
await item.locator('.ci-bell').click({ force: true });
await page.click('.menu >> text=Set a time…');
await page.waitForSelector('.dialog input, [role=dialog] input');
await page.keyboard.type('9am');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
check('the item shows its reminder', (await item.locator('.ci-bell.on').count()) === 1 && (await item.locator('.ci-bell').getAttribute('title')).includes('each period at 09:00'));
if (phone) check('the bell is a finger-sized target', (await item.locator('.ci-bell').evaluate((e) => e.offsetWidth)) >= 28);
await page.screenshot({ path: join(OUT, phone ? 'item-phone.png' : 'item.png') });

// a bad time is refused with a message, nothing is set
const second = box.locator('.ci').nth(1);
await second.hover();
await second.locator('.ci-bell').click({ force: true });
await page.click('.menu >> text=Set a time…');
await page.waitForSelector('.dialog input, [role=dialog] input');
await page.keyboard.type('whenever');
await page.keyboard.press('Enter');
await page.waitForTimeout(400);
check('a time that cannot be read sets nothing', (await second.locator('.ci-bell.on').count()) === 0);

// the attendance page of a repeating list
await bar.locator('button[aria-label="Open the attendance page"]').click({ force: true });
await page.waitForSelector('.world > .block');
await page.waitForTimeout(1200);
check('its attendance page has the period table', (await page.locator('.world').innerText()).includes('Period starting') || (await page.locator('.world input, .world textarea').evaluateAll((els) => els.some((e) => /Period starting/.test(e.value ?? '')))));
check('and says the list clears itself every day at 05:30', (await page.locator('.world').innerText()).includes('clears itself every day at 05:30'));
await page.screenshot({ path: join(OUT, phone ? 'attendance-phone.png' : 'attendance.png') });

check('no console errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);
