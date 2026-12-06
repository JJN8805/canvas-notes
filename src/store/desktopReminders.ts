/**
 * Reminders on a computer: while Canvas Notes is running, each reminder set with a to-do item's bell is shown when its time comes, as the
 * operating system's notification (or, when the window is in front, as a message with a Done button). The rules are pure
 * (lib/desktopReminders.ts, lib/repeat.ts); a phone does this with native alarms instead and is not touched by anything here. It runs only in
 * the desktop app, only when switched on in Settings → General (a per-device choice, on to begin with).
 */
import { create } from 'zustand';
import type { ChecklistBlock } from '../types';
import { remindersBetween, type WidgetReminder } from '../lib/homeWidgets';
import { cleanThrough, parseRef, pickDue } from '../lib/desktopReminders';
import { get, updateBlock, useNotes } from './notes';
import { everything } from './homeWidgets';
import { toast } from './ui';

const ENABLED_KEY = 'ui.desktopReminders';
const THROUGH_KEY = 'ui.desktopReminders.through';
const AHEAD_MS = 36 * 60 * 60 * 1000;
const BEHIND_MS = 12 * 60 * 60 * 1000;

const isDesktopApp = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window && !/Android/i.test(navigator.userAgent);

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== 'off';
  } catch {
    return true;
  }
}

export type Permission = 'unknown' | 'granted' | 'denied';

export const useDesktopReminders = create<{ available: boolean; enabled: boolean; permission: Permission }>(() => ({ available: false, enabled: readEnabled(), permission: 'unknown' }));

async function notifier() {
  return import('@tauri-apps/plugin-notification');
}

/** Asks the system once whether notifications may be shown; remembers the answer for the settings page. */
export async function checkPermission(ask = false): Promise<Permission> {
  try {
    const n = await notifier();
    let granted = await n.isPermissionGranted();
    if (!granted && ask) granted = (await n.requestPermission()) === 'granted';
    const permission: Permission = granted ? 'granted' : ask ? 'denied' : 'unknown';
    useDesktopReminders.setState({ permission });
    return permission;
  } catch (e) {
    console.warn('Notifications', e);
    useDesktopReminders.setState({ permission: 'denied' });
    return 'denied';
  }
}

export function setDesktopReminders(on: boolean) {
  try {
    localStorage.setItem(ENABLED_KEY, on ? 'on' : 'off');
  } catch {
    /* not remembered: on next start it is on again */
  }
  useDesktopReminders.setState({ enabled: on });
  if (on) void checkPermission(true).then(() => void refresh());
}

async function show(title: string, body: string): Promise<boolean> {
  try {
    const n = await notifier();
    if (!(await n.isPermissionGranted()) && (await checkPermission(true)) !== 'granted') return false;
    n.sendNotification({ title, body });
    return true;
  } catch (e) {
    console.warn('Notification', e);
    return false;
  }
}

/** A notification to prove it works (Settings → General). Says what happened, either way. */
export async function sendTestNotification(): Promise<void> {
  const ok = await show('Canvas Notes', 'This is how a reminder looks on this computer.');
  if (!ok) toast('The system did not allow a notification. Turn notifications on for Canvas Notes in your computer’s settings.');
}

/* ------------------------------ the schedule ------------------------------ */

let upcoming: WidgetReminder[] = [];

/** Reads every page of every workspace and works out the coming reminders (and those of the last hours). */
async function refresh() {
  if (!useDesktopReminders.getState().enabled) {
    upcoming = [];
    return;
  }
  const { pages, names } = await everything();
  const now = Date.now();
  upcoming = remindersBetween(pages, names, now - BEHIND_MS, now + AHEAD_MS);
}

/** Whether the item is ticked right now, as far as the pages in memory say (the open workspace); otherwise as of the last refresh. */
function ticked(ref: string): boolean {
  const r = parseRef(ref);
  const page = r && get().pages[r.page];
  const block = page && page.blocks.find((b): b is ChecklistBlock => b.id === r.block && b.type === 'checklist');
  return !!block && !!r && !!block.items.find((i) => i.id === r.item)?.done;
}

function markDone(ref: string) {
  const r = parseRef(ref);
  if (!r || !get().pages[r.page]) return;
  updateBlock<ChecklistBlock>(r.page, r.block, (b) => {
    const item = b.items.find((i) => i.id === r.item);
    if (item) item.done = true;
  });
}

const inFront = () => typeof document !== 'undefined' && !document.hidden && document.hasFocus();

async function tick() {
  const state = useDesktopReminders.getState();
  if (!state.enabled) return;
  const now = Date.now();
  let through: number;
  try {
    through = cleanThrough(localStorage.getItem(THROUGH_KEY), now);
    localStorage.setItem(THROUGH_KEY, String(now));
  } catch {
    through = now;
  }
  const { fire, more } = pickDue(upcoming, through, now, ticked);
  for (const r of fire) {
    const canTick = !!parseRef(r.ref) && !!get().pages[parseRef(r.ref)!.page];
    if (inFront()) toast(`Reminder: ${r.text}  (${r.from})`, canTick ? { label: 'Done', run: () => markDone(r.ref) } : undefined, 12000);
    else await show(r.text, r.from);
  }
  if (more > 0) {
    if (inFront()) toast(`${more} more reminder${more === 1 ? '' : 's'} came due.`);
    else await show('Canvas Notes', `${more} more reminder${more === 1 ? '' : 's'} came due.`);
  }
}

let started = false;

/** Started once the notes are loaded. Does nothing outside the desktop app. */
export async function startDesktopReminders(): Promise<void> {
  if (started || !isDesktopApp()) return;
  started = true;
  useDesktopReminders.setState({ available: true });
  void checkPermission(false);
  await refresh().catch((e) => console.warn('Reminders', e));
  void tick();
  window.setInterval(() => void tick(), 20_000);
  window.setInterval(() => void refresh().catch(() => {}), 10 * 60_000);
  let timer = 0;
  useNotes.subscribe((s, before) => {
    if (s.pages === before.pages) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void refresh().catch(() => {}), 20_000); // reading every page is not cheap, so not on every keystroke
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refresh().catch(() => {});
  });
}
