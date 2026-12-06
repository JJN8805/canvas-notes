/**
 * The phone's home screen widgets (pure). The app publishes a *snapshot* (to-do lists and the words of recent pages) for the widgets to
 * show; the widgets queue what the person does (tick, add, quick note, open) and the app applies it later. Everything coming back from
 * the widgets is checked here before it touches a note.
 */
import type { Block, ChecklistBlock, Page } from '../types';
import { isSafeId } from '../storage/validate';
import { cleanCapture, cleanTitle, INBOX_TITLE } from './capture';
import { dateKey } from './daily';
import { blockPlainText } from './pageText';
import { isArchived, kindOf } from './pages';
import { sheetForContent } from './sheet';
import { workspaceOf } from './workspaces';
import { advanceTo, periodAt, remindersIn, resetsIn } from './repeat';

export interface WidgetItem {
  /** `pageId|blockId|itemId` */
  ref: string;
  text: string;
  done: boolean;
  from?: string;
}
export interface WidgetList {
  /** `today`, or `pageId|blockId` */
  id: string;
  title: string;
  items: WidgetItem[];
}
/** A notification the phone shows at `at` (epoch ms) even with the app closed: unless the item has been ticked by then. */
export interface WidgetReminder {
  /** `ref@at`: one per item per moment, so a reminder is never shown twice. */
  id: string;
  at: number;
  text: string;
  /** The page it is on, with its workspace when there is more than one. */
  from: string;
  /** `pageId|blockId|itemId` */
  ref: string;
}
/** The moment a repeating list clears (epoch ms): the phone shows it unticked from then on. `list` is `pageId|blockId`. */
export interface WidgetReset {
  list: string;
  at: number;
}
export interface WidgetSnapshot {
  v: 1;
  lists: WidgetList[];
  pages: { id: string; title: string; text: string }[];
  reminders: WidgetReminder[];
  resets: WidgetReset[];
  /** Note boxes the person made into widgets (`pageId|blockId`), with their words. */
  notes: { id: string; title: string; text: string }[];
}

export type WidgetAction =
  | { id: string; at: number; type: 'toggle'; itemId: string; done: boolean }
  | { id: string; at: number; type: 'add'; list: string; text: string }
  | { id: string; at: number; type: 'capture'; text: string; title?: string; page?: string; checklist?: boolean }
  | { id: string; at: number; type: 'open'; page: string };

const LIMITS = { today: 50, lists: 60, items: 100, pages: 60, itemText: 300, pageText: 1200, reminders: 300, resets: 300, resetsPerList: 30, boxes: 30 } as const;
/** How far ahead the phone is told about reminders (it can only wake for what it was told, so the app should be opened now and then) and resets. */
export const REMIND_DAYS = 14;
export const RESET_DAYS = 60;

const title = (p: Page) => p.title.trim() || 'Untitled';
const usable = (p: Page) => kindOf(p) !== 'template' && !isArchived(p);
const lists = (p: Page): ChecklistBlock[] => p.blocks.filter((b): b is ChecklistBlock => b.type === 'checklist');

/** A page's name for a list of many: with its workspace's name when there is more than one workspace. */
const placeOf = (names: ReadonlyMap<string, string>) => (p: Page) => (names.size > 1 ? `${title(p)} · ${names.get(workspaceOf(p)) ?? ''}` : title(p)).replace(/ · $/, '');

/** The reminders of every page that can have them (not templates, not archived) that fall in (from, to], soonest first: what a phone or a computer must show. */
export function remindersBetween(pages: readonly Page[], names: ReadonlyMap<string, string>, from: number, to: number): WidgetReminder[] {
  const place = placeOf(names);
  const out: WidgetReminder[] = [];
  for (const p of pages.filter(usable)) {
    for (const b of lists(p)) {
      if (!isSafeId(b.id) || !isSafeId(p.id)) continue;
      for (const f of remindersIn(b, from, to)) {
        const ref = `${p.id}|${b.id}|${f.itemId}`;
        if (isSafeId(f.itemId)) out.push({ id: `${ref}@${f.at}`, at: f.at, text: f.text.slice(0, LIMITS.itemText), from: place(p), ref });
      }
    }
  }
  return out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

export const emptySnapshot = (): WidgetSnapshot => ({ v: 1, lists: [], pages: [], reminders: [], resets: [], notes: [] });

/** What the widgets show, from every page of every workspace (`names`: workspace id → name, used when there is more than one). */
export function buildSnapshot(pages: readonly Page[], names: ReadonlyMap<string, string>, now: number = Date.now(), boxes: readonly string[] = []): WidgetSnapshot {
  const mine = pages.filter(usable).sort((a, b) => b.updated - a.updated);
  const place = placeOf(names);
  const today: WidgetItem[] = [];
  const out: WidgetList[] = [];
  const reminders: WidgetReminder[] = [];
  const resets: WidgetReset[] = [];
  for (const p of mine) {
    const own = lists(p).filter((b) => isSafeId(b.id) && isSafeId(p.id));
    own.forEach((b, n) => {
      const items = b.items
        .filter((i) => isSafeId(i.id) && i.text.trim())
        .map((i) => ({ ref: `${p.id}|${b.id}|${i.id}`, text: i.text.trim().slice(0, LIMITS.itemText), done: i.done }));
      for (const i of items) if (!i.done && today.length < LIMITS.today) today.push({ ...i, from: place(p) });
      for (const f of remindersIn(b, now, now + REMIND_DAYS * 86_400_000)) {
        const ref = `${p.id}|${b.id}|${f.itemId}`;
        if (isSafeId(f.itemId)) reminders.push({ id: `${ref}@${f.at}`, at: f.at, text: f.text.slice(0, LIMITS.itemText), from: place(p), ref });
      }
      for (const at of resetsIn(b, now, now + RESET_DAYS * 86_400_000, LIMITS.resetsPerList)) resets.push({ list: `${p.id}|${b.id}`, at });
      if (out.length < LIMITS.lists) out.push({ id: `${p.id}|${b.id}`, title: own.length > 1 ? `${place(p)} (${n + 1})` : place(p), items: items.slice(0, LIMITS.items) });
    });
  }
  const notes: WidgetSnapshot['notes'] = [];
  for (const ref of boxes.slice(0, LIMITS.boxes)) {
    const [pageId, blockId] = ref.split('|');
    const p = mine.find((x) => x.id === pageId);
    const b = p?.blocks.find((x) => x.id === blockId);
    if (!p || !b || b.type !== 'note' || b.style === 'code' || !isSafeId(pageId) || !isSafeId(blockId)) continue;
    const header = b.header?.trim();
    // The note's words include its header as a first line; the widget already shows the header as its title.
    const lines = blockPlainText(b).split('\n');
    const words = header && lines[0]?.trim() === header ? lines.slice(1).join('\n').trim() : lines.join('\n');
    notes.push({ id: `${pageId}|${blockId}`, title: header || place(p), text: words.slice(0, LIMITS.pageText) });
  }
  return {
    v: 1,
    notes,
    reminders: reminders.sort((a, b) => a.at - b.at).slice(0, LIMITS.reminders),
    resets: resets.sort((a, b) => a.at - b.at).slice(0, LIMITS.resets),
    lists: [{ id: 'today', title: 'To do', items: today }, ...out],
    pages: mine
      .filter((p) => kindOf(p) === 'page' && isSafeId(p.id))
      .slice(0, LIMITS.pages)
      .map((p) => ({ id: p.id, title: place(p), text: p.blocks.map(blockPlainText).filter((t) => t.trim()).join('\n').slice(0, LIMITS.pageText) })),
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The queued actions as the widgets wrote them. Anything that is not exactly an action is left out (and so acknowledged away). */
export function parseActions(raw: unknown): { actions: WidgetAction[]; rejected: string[] } {
  const actions: WidgetAction[] = [];
  const rejected: string[] = [];
  let list: unknown;
  try {
    list = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return { actions, rejected };
  }
  if (!Array.isArray(list)) return { actions, rejected };
  for (const a of list.slice(0, 500)) {
    if (!isObj(a) || !isSafeId(a.id)) continue;
    const base = { id: a.id, at: typeof a.at === 'number' && Number.isFinite(a.at) ? a.at : Date.now() };
    const itemId = typeof a.ref === 'string' ? a.ref.split('|')[2] : undefined;
    const text = cleanCapture(a.text);
    if (a.type === 'toggle' && isSafeId(itemId) && typeof a.done === 'boolean') actions.push({ ...base, type: 'toggle', itemId, done: a.done });
    else if (a.type === 'add' && text && typeof a.list === 'string' && (a.list === 'today' || (a.list.split('|').length === 2 && a.list.split('|').every(isSafeId))))
      actions.push({ ...base, type: 'add', list: a.list, text: text.replace(/\s*\n\s*/g, ' ') });
    else if (a.type === 'capture' && text) {
      const title = cleanTitle(a.title);
      actions.push({ ...base, type: 'capture', text, ...(title ? { title } : {}), ...(isSafeId(a.page) ? { page: a.page } : {}), ...(a.checklist === true ? { checklist: true } : {}) });
    }
    else if (a.type === 'open' && isSafeId(a.page)) actions.push({ ...base, type: 'open', page: a.page });
    else rejected.push(a.id);
  }
  return { actions, rejected };
}

/** The id an item added on a widget gets (the widget uses the same one, so a tick made before the app ran finds it). */
export const addedItemId = (actionId: string) => 'w' + actionId.replace(/-/g, '');

/** Ticks or unticks one item, wherever it is now. Null when nothing needs saving (gone, already so, or an old tick on a daily list). */
export function applyToggle(pages: readonly Page[], a: Extract<WidgetAction, { type: 'toggle' }>, today: string): Page | null {
  for (const p of pages) {
    for (const found of lists(p)) {
      if (!found.items.some((i) => i.id === a.itemId)) continue;
      // A list that clears itself every period: close the periods that ended before this tick was made (logging what was ticked
      // until then), so a tick made after the boundary belongs to the new period, not the old one.
      if (found.repeat && periodAt(found.repeat, a.at) < found.repeat.k) return null; // a tick from a period that was already closed
      const { block: b, closed } = advanceTo(found, a.at);
      const item = b.items.find((i) => i.id === a.itemId)!;
      const save = (block: ChecklistBlock): Page => ({ ...p, updated: Math.max(p.updated, a.at), blocks: p.blocks.map((x) => (x.id === found.id ? block : x)) });
      // A daily-tracked list starts fresh each day: yesterday's tick must not count for today.
      if (item.done === a.done || (b.track && dateKey(new Date(a.at)) !== today)) return closed.length ? save(b) : null;
      return save({ ...b, items: b.items.map((i) => (i.id === a.itemId ? { ...i, done: a.done } : i)) });
    }
  }
  return null;
}

export type AddResult = { page: Page; created: boolean } | null;

/**
 * Adds a to-do to the list it was typed on; when that list is gone (or it was the combined "To do" list), to the Inbox page of the
 * workspace, so nothing typed is ever lost. Null when it is already there.
 */
export function applyAdd(pages: readonly Page[], a: Extract<WidgetAction, { type: 'add' }>, workspace: string, mkId: () => string): AddResult {
  const id = addedItemId(a.id);
  if (pages.some((p) => lists(p).some((b) => b.items.some((i) => i.id === id)))) return null;
  const item = { id, text: a.text, done: false };
  const append = (p: Page, blockId: string): Page => ({
    ...p,
    updated: Math.max(p.updated, a.at),
    blocks: p.blocks.map((x) => (x.id === blockId && x.type === 'checklist' ? { ...x, items: [...x.items.filter((i) => i.text.trim()), item] } : x)),
  });
  if (a.list !== 'today') {
    const [pageId, blockId] = a.list.split('|');
    const p = pages.find((x) => x.id === pageId && usable(x));
    if (p && lists(p).some((b) => b.id === blockId)) return { page: append(p, blockId), created: false };
  }
  const inbox = pages.find((p) => usable(p) && !p.dailyDate && workspaceOf(p) === workspace && p.title.trim() === INBOX_TITLE);
  const existing = inbox ? lists(inbox)[0] : undefined;
  if (inbox && existing) return { page: append(inbox, existing.id), created: false };
  const y = inbox?.blocks.reduce((m, b) => Math.max(m, b.y + (b.ah ?? b.h) + 24), 0) ?? 40;
  const z = (inbox?.blocks.reduce((m, b) => Math.max(m, b.z || 0), 0) ?? 0) + 1;
  const list: Block = { id: mkId(), type: 'checklist', x: 40, y, w: 288, h: 48, z, items: [item] };
  if (inbox) return { page: { ...inbox, blocks: [...inbox.blocks, list], updated: Math.max(inbox.updated, a.at) }, created: false };
  const page: Page = { id: mkId(), title: INBOX_TITLE, groupId: null, tags: [], blocks: [list], arrows: [], created: a.at, updated: a.at, rev: 0, sheet: sheetForContent([list]), ...(workspace ? { workspace } : {}) };
  return { page, created: true };
}

/** Whether a box can be shown as a home screen widget, and which kind: a checklist as a to-do widget, a text or sticky note as a note widget. */
export function widgetKindOf(b: Block): 'list' | 'note' | null {
  if (b.type === 'checklist') return 'list';
  if (b.type === 'note' && b.style !== 'code' && !b.doc) return 'note';
  return null;
}
