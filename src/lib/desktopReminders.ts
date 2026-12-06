/**
 * Reminders on a computer (pure). The phone has its own, from native alarms (lib/homeWidgets.ts, plugins/homewidgets); a computer shows
 * them while Canvas Notes is running, from the same list (`remindersBetween`), so the two can never disagree about what is due.
 */
import type { WidgetReminder } from './homeWidgets';

/** A reminder the computer slept through (or the app was closed for) is still shown if it is no older than this. */
export const GRACE_MS = 12 * 60 * 60 * 1000;
/** More than this many due at once are summarised in one notification, so a morning's backlog is not a wall of them. */
export const MAX_AT_ONCE = 4;

export interface DueNow {
  /** Shown one by one, oldest first. */
  fire: WidgetReminder[];
  /** How many more came due; they are said in one extra line. */
  more: number;
}

/**
 * What to show now: reminders that came due after `through` (everything before it has been handled), by `now`, no older than the grace,
 * and whose item is not already ticked.
 */
export function pickDue(upcoming: readonly WidgetReminder[], through: number, now: number, isDone: (ref: string) => boolean): DueNow {
  const due = upcoming
    .filter((r) => r.at > through && r.at <= now && now - r.at <= GRACE_MS && !isDone(r.ref))
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  return { fire: due.slice(0, MAX_AT_ONCE), more: Math.max(0, due.length - MAX_AT_ONCE) };
}

/** The stored "handled up to here" moment: a whole number of milliseconds not in the future, else `now` (a first run shows nothing old). */
export function cleanThrough(raw: unknown, now: number): number {
  const n = typeof raw === 'string' ? Number(raw) : typeof raw === 'number' ? raw : NaN;
  return Number.isFinite(n) && n > 0 && n <= now ? Math.floor(n) : now;
}

/** `pageId|blockId|itemId` split, or null when it is not of that shape. */
export function parseRef(ref: string): { page: string; block: string; item: string } | null {
  const [page, block, item, extra] = ref.split('|');
  return page && block && item && extra === undefined ? { page, block, item } : null;
}
