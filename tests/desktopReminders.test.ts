import { describe, expect, it } from 'vitest';
import { cleanThrough, GRACE_MS, MAX_AT_ONCE, parseRef, pickDue } from '../src/lib/desktopReminders';
import { remindersBetween, type WidgetReminder } from '../src/lib/homeWidgets';
import { startRepeat } from '../src/lib/repeat';
import type { Block, Page } from '../src/types';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const rem = (id: string, when: number, ref = `p|c|${id}`): WidgetReminder => ({ id: `${ref}@${when}`, at: when, text: id.toUpperCase(), from: 'Habits', ref });
const never = () => false;

describe('which reminders a computer shows now', () => {
  const now = at(6, 10, 0);
  it('shows what came due since the last look, oldest first', () => {
    const r = pickDue([rem('b', at(6, 9, 30)), rem('a', at(6, 9, 0)), rem('later', at(6, 11, 0))], at(6, 8, 0), now, never);
    expect(r.fire.map((x) => x.text)).toEqual(['A', 'B']);
    expect(r.more).toBe(0);
  });
  it('does not show one twice: nothing at or before the moment already handled', () => {
    expect(pickDue([rem('a', at(6, 9, 0))], at(6, 9, 0), now, never).fire).toEqual([]);
    expect(pickDue([rem('a', at(6, 9, 0))], at(6, 9, 1), now, never).fire).toEqual([]);
  });
  it('skips an item that is already ticked, and one the computer was off for longer than the grace', () => {
    expect(pickDue([rem('a', at(6, 9, 0))], 0, now, () => true).fire).toEqual([]);
    const old = rem('old', now - GRACE_MS - 1000);
    const fresh = rem('fresh', now - GRACE_MS + 1000);
    expect(pickDue([old, fresh], 0, now, never).fire.map((x) => x.text)).toEqual(['FRESH']);
  });
  it('summarises a backlog instead of showing a wall of them', () => {
    const many = Array.from({ length: MAX_AT_ONCE + 3 }, (_, i) => rem('r' + i, at(6, 8, i)));
    const r = pickDue(many, 0, now, never);
    expect(r.fire).toHaveLength(MAX_AT_ONCE);
    expect(r.more).toBe(3);
  });
});

describe('the remembered "handled up to here" moment', () => {
  it('is kept when sensible, and is now on a first run or when it is rubbish or in the future', () => {
    const now = 1_800_000_000_000;
    expect(cleanThrough(String(now - 5000), now)).toBe(now - 5000);
    for (const bad of [null, undefined, '', 'x', '-5', '0', String(now + 60_000), NaN, {}]) expect(cleanThrough(bad, now)).toBe(now);
  });
  it('splits a reference to an item', () => {
    expect(parseRef('p1|c1|i1')).toEqual({ page: 'p1', block: 'c1', item: 'i1' });
    for (const bad of ['', 'p1', 'p1|c1', 'p1|c1|i1|x', '||']) expect(parseRef(bad)).toBeNull();
  });
});

describe('the reminders of every page, for a phone or a computer', () => {
  const list = (id: string, items: [string, string, boolean, unknown?][], extra: object = {}): Block =>
    ({ id, type: 'checklist', x: 0, y: 0, w: 200, h: 50, z: 1, items: items.map(([i, text, done, remind]) => ({ id: i, text, done, ...(remind ? { remind } : {}) })), ...extra }) as Block;
  const page = (id: string, title: string, blocks: Block[], extra: Partial<Page> = {}): Page => ({ id, title, groupId: null, tags: [], blocks, arrows: [], created: 1, updated: 1, rev: 1, sheet: null, ...extra });
  const pages = [
    page('p1', 'Habits', [list('c1', [['a', 'Water', false, { time: '09:00', date: '2026-12-06' }], ['b', 'Walk', true, { time: '09:00', date: '2026-12-06' }]])]),
    page('p2', 'Weekly', [list('c2', [['d', 'Plan', false, { time: '08:00' }]], { repeat: startRepeat('days', 1, '05:00', new Date(2026, 11, 1)) })], { workspace: 'w1' }),
    page('p3', 'Old', [list('c3', [['e', 'Gone', false, { time: '09:00', date: '2026-12-06' }]])], { archived: true }),
    page('t', 'Tpl', [list('c4', [['f', 'Tpl item', false, { time: '09:00', date: '2026-12-06' }]])], { kind: 'template' }),
  ];
  const names = new Map([['', 'Main'], ['w1', 'Study']]);
  it('lists them across workspaces, soonest first, leaving out ticked items, archived pages and templates', () => {
    const r = remindersBetween(pages, names, at(6, 0, 0), at(7, 23, 0));
    // "Plan" repeats every day at 08:00, so it is there on the 6th and the 7th; "Water" is once, on the 6th at 09:00
    expect(r.map((x) => [x.text, x.from, new Date(x.at).getDate(), new Date(x.at).getHours()])).toEqual([
      ['Plan', 'Weekly · Study', 6, 8],
      ['Water', 'Habits · Main', 6, 9],
      ['Plan', 'Weekly · Study', 7, 8],
    ]);
    expect(r[1].ref).toBe('p1|c1|a');
  });
  it('is empty for a range with nothing in it', () => {
    expect(remindersBetween(pages, names, at(1, 0), at(1, 1))).toEqual([]);
  });
});
