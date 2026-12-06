/**
 * Keeps the phone's home screen widgets and the notes in step. On Android the widgets work with the app closed; whenever the app runs
 * (at start, and each time it comes back to the front) what was done on them is applied to the notes, and a fresh snapshot is published
 * a few seconds after anything changes. Nothing here runs on a laptop or in the browser.
 */
import { invoke } from '@tauri-apps/api/core';
import { create } from 'zustand';
import type { Page } from '../types';
import { adopt, listWorkspaces, splitGroups } from '../lib/workspaces';
import { applyAdd, applyToggle, buildSnapshot, emptySnapshot, parseActions } from '../lib/homeWidgets';
import { MAIN_NAME_KEY } from './notes/workspaceMemory';
import { dateKey } from '../lib/daily';
import { newId } from '../lib/util';
import { flushAll, get, getStorage, refreshFromDisk, useNotes } from './notes';
import { captureTo } from './capture';
import { openPageAnywhere } from './workspaces';
import { history } from './history';
import { featureOn } from './features';
import { toast } from './ui';

export type WidgetKind = 'list' | 'capture' | 'page';

export const useHomeWidgets = create<{ available: boolean; canPin: boolean; notifications: boolean; exact: boolean }>(() => ({ available: false, canPin: false, notifications: true, exact: true }));

const call = <T,>(command: string, args?: Record<string, unknown>) => invoke<T>(`plugin:homewidgets|${command}`, args);

interface PhoneStatus {
  placed: number;
  /** A widget made from a box in the app is still waiting to be placed. */
  pending: boolean;
  canPin: boolean;
  notifications: boolean;
  exact: boolean;
}

let started = false;
let running: Promise<void> = Promise.resolve();
/** One thing at a time: applying and publishing both read and write the same notes. */
const queued = (job: () => Promise<void>) => (running = running.then(job).catch((e) => console.error('Home screen widgets', e)));

export async function everything() {
  const storage = getStorage();
  const loaded = await storage.loadAll();
  const rows = splitGroups(loaded.groups, null).workspaces;
  const pages = adopt(loaded.pages, rows);
  const mainName = (await storage.getSetting(MAIN_NAME_KEY).catch(() => null)) ?? get().mainName;
  return { pages, names: new Map(listWorkspaces(rows, mainName).map((w) => [w.id, w.name])) };
}

const BOXES_KEY = 'widgets.boxes';
/** The boxes made into widgets (`pageId|blockId`), newest last. A setting of this device: widgets are placed on one phone only. */
async function pinnedBoxes(): Promise<string[]> {
  try {
    const v = JSON.parse((await getStorage().getSetting(BOXES_KEY)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-30) : [];
  } catch {
    return [];
  }
}

async function publish() {
  await flushAll();
  let snapshot = emptySnapshot();
  if (featureOn('widgets')) {
    const { pages, names } = await everything();
    snapshot = buildSnapshot(pages, names, Date.now(), await pinnedBoxes());
  }
  await call('publish', { snapshot: JSON.stringify(snapshot) });
}

/** Applies what was done on the widgets. An action is acknowledged only once its note is saved. */
async function drain() {
  const { actions, rejected } = parseActions((await call<{ actions: string }>('pending')).actions);
  if (!actions.length && !rejected.length) return;
  await flushAll();
  const storage = getStorage();
  const pages = new Map<string, Page>((await everything()).pages.map((p) => [p.id, p]));
  const done = [...rejected];
  const workspace = get().workspace ?? '';
  const today = dateKey();
  let changed = 0;
  let open: string | null = null;
  const save = async (page: Page) => {
    const res = await storage.savePage(page);
    if (!res.ok) return false;
    pages.set(page.id, (await storage.loadPage(page.id)) ?? page);
    history.clear(page.id);
    changed++;
    return true;
  };
  for (const a of [...actions].sort((x, y) => x.at - y.at)) {
    if (a.type === 'open') {
      open = a.page;
      done.push(a.id);
    } else if (a.type === 'capture') {
      const id = await captureTo(workspace, a.text, { title: a.title, page: a.page, checklist: a.checklist });
      if (id) {
        const saved = await storage.loadPage(id);
        if (saved) pages.set(id, saved);
        done.push(a.id);
      }
    } else {
      const page = a.type === 'toggle' ? applyToggle([...pages.values()], a, today) : applyAdd([...pages.values()], a, workspace, newId)?.page ?? null;
      if (!page || (await save(page))) done.push(a.id);
    }
  }
  if (changed) await refreshFromDisk();
  await call('ack', { ids: done });
  if (changed) toast(`${changed === 1 ? 'A change' : `${changed} changes`} from your home screen widgets added.`);
  if (open) await openPageAnywhere(open);
}

const sync = () => queued(async () => {
  await drain();
  await publish();
});

/** Started once the notes are loaded. Does nothing where there are no home screen widgets. */
export async function startHomeWidgets(): Promise<void> {
  if (started || !('__TAURI_INTERNALS__' in window)) return;
  started = true;
  let status: PhoneStatus;
  try {
    status = await call<PhoneStatus>('status');
  } catch {
    return; // not Android: the commands do not exist
  }
  useHomeWidgets.setState({ available: true, canPin: status.canPin, notifications: status.notifications, exact: status.exact });
  void sync();
  let timer = 0;
  useNotes.subscribe((s, before) => {
    if (s.pages === before.pages && s.workspaces === before.workspaces) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void queued(publish), 3000);
  });
  document.addEventListener('visibilitychange', () => {
    window.clearTimeout(timer);
    if (document.hidden) void queued(publish);
    else {
      void sync();
      void refreshStatus(); // the answer to the notification question, or a change made in the phone's settings
    }
  });
}

/** Asks Android to put a widget on the home screen (it shows its own confirmation). */
export async function addHomeWidget(kind: WidgetKind): Promise<void> {
  await queued(publish);
  try {
    const { asked } = await call<{ asked: boolean }>('pin', { kind });
    if (!asked) toast('Long-press your home screen, choose Widgets, then Canvas Notes.');
  } catch (e) {
    console.error(e);
    toast('Long-press your home screen, choose Widgets, then Canvas Notes.');
  }
}

async function refreshStatus() {
  try {
    const s = await call<PhoneStatus>('status');
    useHomeWidgets.setState({ notifications: s.notifications, exact: s.exact });
  } catch {
    /* not Android */
  }
}

/**
 * Called when a reminder is set: on a phone, makes sure Android will show it. Android 13 and later ask the person themselves;
 * if they have said no before, the app says where to turn it on. Does nothing on a laptop or in the browser.
 */
export async function ensureNotifications(): Promise<void> {
  if (!('__TAURI_INTERNALS__' in window)) return;
  try {
    const s = await call<PhoneStatus>('permit');
    useHomeWidgets.setState({ notifications: s.notifications, exact: s.exact });
    if (!s.notifications) window.setTimeout(() => void refreshStatus(), 4000);
    await queued(publish); // the phone wakes at what the snapshot lists, so give it the new reminder now
  } catch {
    /* not Android: no commands */
  }
}

/** The phone's own page where this app can be allowed to ring on the exact minute. */
export const openExactAlarmSettings = () => call('exact').catch((e) => console.error(e));

/** The phone's own page for this app's notifications. */
export const openNotificationSettings = () => call('alerts').catch((e) => console.error(e));

/**
 * Makes one box a widget: a checklist becomes a to-do widget for that list, a text or sticky note a widget showing that note. The widget
 * is bound to the box when Android adds it, so nothing is asked. Pinning is Android's own confirmation; where it is not offered the
 * person is told how to add it by hand (it then asks what to show, and lists the box).
 */
export async function addBoxWidget(pageId: string, blockId: string, kind: 'list' | 'note'): Promise<void> {
  const ref = `${pageId}|${blockId}`;
  const storage = getStorage();
  const now = (await pinnedBoxes()).filter((x) => x !== ref);
  if (kind === 'note') await storage.setSetting(BOXES_KEY, JSON.stringify([...now, ref].slice(-30)));
  await queued(publish);
  const byHand = () =>
    toast(`If no widget appeared, long-press your home screen, choose Widgets, then Canvas Notes, and add the ${kind === 'list' ? '“To-do list”' : '“Page”'} widget: it will show this box (it is ready for 10 minutes).`, undefined, 12000);
  try {
    const { asked } = await call<{ asked: boolean }>('pin', { kind, choice: ref });
    if (!asked) return byHand();
  } catch (e) {
    console.error(e);
    return byHand();
  }
  // Some phones accept the request and never show their confirmation (MIUI, when background pop-ups are off). Android allocates a widget id
  // even then, so counting widgets proves nothing: the box is only "used up" once a widget has been bound to it. Say what to do instead.
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => window.setTimeout(r, 2000));
    if (!(await stillWaiting())) return;
  }
  byHand();
}

async function stillWaiting(): Promise<boolean> {
  try {
    return (await call<PhoneStatus>('status')).pending;
  } catch {
    return false;
  }
}
