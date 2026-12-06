/**
 * Lists that clear themselves in a loop, and reminders on items: the actions and the one place periods are closed while the app is
 * open (the rules are in lib/repeat.ts; the phone's own wake-ups come through store/homeWidgets.ts).
 */
import type { Draft } from 'immer';
import type { ChecklistBlock, ChecklistRepeat, ItemReminder } from '../types';
import { describeRepeat } from '../lib/attendance';
import { isTemplate } from '../lib/pages';
import { advanceTo, describeReminder, parseReminder, startRepeat } from '../lib/repeat';
import { flushAll, get, getStorage, mutatePage, updateBlock, useNotes } from './notes';
import { ask, confirmDanger, openMenu, toast } from './ui';

export function setRepeat(pageId: string, blockId: string, rule: ChecklistRepeat | null) {
  updateBlock<ChecklistBlock>(pageId, blockId, (b) => {
    if (rule) b.repeat = rule;
    else delete b.repeat;
  });
}

export function setReminder(pageId: string, blockId: string, itemId: string, remind: ItemReminder | null) {
  updateBlock<ChecklistBlock>(pageId, blockId, (b) => {
    const item = b.items.find((i) => i.id === itemId);
    if (!item) return;
    if (remind) item.remind = remind;
    else delete item.remind;
  });
}

/** Asks for the reset time and starts the loop. */
async function begin(pageId: string, block: ChecklistBlock, every: ChecklistRepeat['every'], n: number) {
  const at = await ask({ title: 'Clear the list at…', text: 'The time of day a period ends and the ticks are cleared. Ticks are logged first.', initial: block.repeat?.at ?? '05:00', placeholder: 'HH:MM, e.g. 05:00', okLabel: 'Start' });
  if (at === null) return;
  const t = /^(\d{1,2}):(\d{2})$/.exec(at.trim());
  if (!t || Number(t[1]) > 23 || Number(t[2]) > 59) return void toast('That is not a time. Use HH:MM, for example 05:00.');
  const rule = startRepeat(every, n, `${t[1].padStart(2, '0')}:${t[2]}`);
  // Keep the log of an earlier rule on the same list so changing the period does not lose the history.
  setRepeat(pageId, block.id, { ...rule, log: block.repeat?.log ?? [] });
  toast(`This list clears ${describeRepeat(rule)} and logs each period. Open Attendance to see them.`);
}

/** The menu on a checklist's bar: how often it clears. */
export function chooseRepeat(anchor: HTMLElement, pageId: string, block: ChecklistBlock) {
  const r = block.repeat;
  openMenu(anchor, [
    { heading: r ? `Clears ${describeRepeat(r)}` : 'Clear this list…' },
    { label: 'Every day', icon: 'today', check: r?.every === 'days' && r.n === 1, action: () => void begin(pageId, block, 'days', 1) },
    { label: 'Every week', icon: 'calendar', check: r?.every === 'weeks' && r.n === 1, action: () => void begin(pageId, block, 'weeks', 1) },
    { label: 'Every month', icon: 'calendar', check: r?.every === 'months' && r.n === 1, action: () => void begin(pageId, block, 'months', 1) },
    {
      label: 'Every N days…',
      icon: 'repeat',
      action: () =>
        void ask({ title: 'Clear every how many days?', initial: r?.every === 'days' ? String(r.n) : '3', placeholder: '1 to 365', okLabel: 'Next' }).then((v) => {
          const n = Number(v);
          if (v !== null && Number.isInteger(n) && n >= 1 && n <= 365) void begin(pageId, block, 'days', n);
          else if (v !== null) toast('Use a whole number from 1 to 365.');
        }),
    },
    ...(r
      ? [
          { separator: true as const },
          {
            label: 'Stop repeating',
            icon: 'close' as const,
            danger: true,
            action: () =>
              void confirmDanger('Stop clearing this list?', 'The ticks stay as they are. The log of finished periods is forgotten.', 'Stop').then((ok) => ok && setRepeat(pageId, block.id, null)),
          },
        ]
      : []),
  ]);
}

/** The menu on one item's bell: when to be reminded. */
export function chooseReminder(anchor: HTMLElement, pageId: string, block: ChecklistBlock, itemId: string) {
  const item = block.items.find((i) => i.id === itemId);
  if (!item) return;
  const repeating = !!block.repeat;
  openMenu(anchor, [
    { heading: item.remind ? `Remind me ${describeReminder(item.remind)}` : 'Remind me…' },
    {
      label: item.remind ? 'Change the time…' : 'Set a time…',
      action: () =>
        void ask({
          title: 'Remind me at…',
          text: repeating ? 'A time such as 9am repeats every period. Add "day 3" for the third day of each period, or a date such as 2026-12-25 9am for once.' : 'A time such as 9am (the next time it is 9), or "tomorrow 9am", or a date such as 2026-12-25 9am.',
          initial: '',
          placeholder: '9am',
          okLabel: 'Set',
        }).then((v) => {
          if (v === null) return;
          const r = parseReminder(v, repeating);
          if (!r) return void toast('I could not read that. Try 9am, 17:30, tomorrow 8am or day 3 9am.');
          setReminder(pageId, block.id, itemId, r);
          // loaded when needed: it is a heavy module and only an Android phone has anything to do with it
          void import('./homeWidgets').then((m) => m.ensureNotifications());
          toast(`Reminder set ${describeReminder(r)}. It shows as a notification on your phone (even with the app closed) and on this computer while Canvas Notes is running.`);
        }),
    },
    ...(item.remind ? [{ label: 'Remove the reminder', danger: true, action: () => setReminder(pageId, block.id, itemId, null) }] : []),
  ]);
}

/**
 * Closes every period that has ended on the pages that are loaded: each is logged and its list cleared. Quiet and one step per page
 * (no undo history: a loop that clears itself is not something to undo). Returns how many lists were cleared.
 */
export function closeDuePeriods(now: number = Date.now()): number {
  let cleared = 0;
  for (const p of Object.values(useNotes.getState().pages)) {
    if (isTemplate(p) || !p.blocks.some((b) => b.type === 'checklist' && b.repeat && advanceTo(b, now).closed.length)) continue;
    mutatePage(
      p.id,
      (d) => {
        d.blocks = d.blocks.map((b) => {
          if (b.type !== 'checklist' || !b.repeat) return b;
          const { block, closed } = advanceTo(b as ChecklistBlock, now);
          if (closed.length) cleared++;
          return block as Draft<typeof b>;
        });
      },
      { history: 'none', touch: false },
    );
  }
  return cleared;
}

/**
 * The same for the pages of the workspaces that are not open. The store holds only the open workspace, so these are read from storage,
 * changed there and saved without touching "last edited" (nothing is shown on screen, and the next time that workspace opens the list
 * is already cleared and logged). A page saved elsewhere in the meantime is left alone: the next pass tries again. Returns how many
 * lists were cleared.
 */
export async function closeDuePeriodsElsewhere(now: number = Date.now()): Promise<number> {
  await flushAll(); // what is open and unsaved is stored first, so nothing here works from an older copy
  const storage = getStorage();
  const open = new Set(Object.keys(get().pages));
  let cleared = 0;
  for (const p of (await storage.loadAll()).pages) {
    if (open.has(p.id) || isTemplate(p) || !p.blocks.some((b) => b.type === 'checklist' && b.repeat)) continue;
    let changed = false;
    const blocks = p.blocks.map((b) => {
      if (b.type !== 'checklist' || !b.repeat) return b;
      const { block, closed } = advanceTo(b, now);
      if (closed.length) {
        changed = true;
        cleared++;
      }
      return block;
    });
    if (changed && !(await storage.savePage({ ...p, blocks })).ok) cleared--; // changed under us: try again next time
  }
  return cleared;
}
