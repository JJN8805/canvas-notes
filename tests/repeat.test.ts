import { describe, expect, it } from 'vitest';
import { advanceTo, boundaryOf, cleanRemind, cleanRepeat, isComplete, periodAt, periodStats, remindersIn, resetsIn, startRepeat } from '../src/lib/repeat';
import { cleanBlock } from '../src/lib/sanitize';
import type { ChecklistBlock, ChecklistRepeat } from '../src/types';

const at = (y: number, m: number, d: number, hh = 0, mm = 0) => new Date(y, m - 1, d, hh, mm).getTime();
const rule = (every: ChecklistRepeat['every'], n: number, time: string, anchor: string, k = 0): ChecklistRepeat => ({ every, n, at: time, anchor, k, log: [] });
const list = (items: [string, boolean][], repeat?: ChecklistRepeat): ChecklistBlock =>
  ({ id: 'c', type: 'checklist', x: 0, y: 0, w: 200, h: 50, z: 1, items: items.map(([id, done]) => ({ id, text: id.toUpperCase(), done })), ...(repeat ? { repeat } : {}) }) as ChecklistBlock;

describe('periods', () => {
  it('counts days, weeks and months from the anchor at the reset time', () => {
    expect(boundaryOf(rule('days', 1, '05:00', '2026-12-01'), 3)).toBe(at(2026, 12, 4, 5));
    expect(boundaryOf(rule('days', 3, '00:00', '2026-12-01'), 2)).toBe(at(2026, 12, 7));
    expect(boundaryOf(rule('weeks', 1, '06:30', '2026-12-02'), 2)).toBe(at(2026, 12, 16, 6, 30));
  });
  it('clamps a month anchored on the 31st to the end of shorter months, without drifting', () => {
    const r = rule('months', 1, '00:00', '2026-01-31');
    expect(boundaryOf(r, 1)).toBe(at(2026, 2, 28));
    expect(boundaryOf(r, 2)).toBe(at(2026, 3, 31));
    expect(boundaryOf(r, 3)).toBe(at(2026, 4, 30));
    expect(boundaryOf(rule('months', 12, '00:00', '2024-02-29'), 1)).toBe(at(2025, 2, 28));
  });
  it('finds the period a moment is in, and is 0 before the first boundary', () => {
    const r = rule('days', 1, '05:00', '2026-12-02');
    expect(periodAt(r, at(2026, 12, 1))).toBe(0);
    expect(periodAt(r, at(2026, 12, 2, 4, 59))).toBe(0);
    expect(periodAt(r, at(2026, 12, 3, 4, 59))).toBe(0);
    expect(periodAt(r, at(2026, 12, 3, 5, 0))).toBe(1);
    const m = rule('months', 1, '00:00', '2026-01-31');
    expect(periodAt(m, at(2026, 2, 27, 23, 59))).toBe(0);
    expect(periodAt(m, at(2026, 2, 28))).toBe(1);
    expect(periodAt(m, at(2026, 3, 30))).toBe(1);
    expect(periodAt(m, at(2027, 1, 31))).toBe(12);
  });
  it('startRepeat begins today and repairs odd input', () => {
    expect(startRepeat('days', 0, '9:00', new Date(2026, 11, 2))).toMatchObject({ n: 1, at: '00:00', anchor: '2026-12-02', k: 0, log: [] });
    expect(startRepeat('weeks', 2, '07:15', new Date(2026, 11, 2))).toMatchObject({ every: 'weeks', n: 2, at: '07:15' });
  });
});

describe('clearing a list at the end of its period', () => {
  const r = rule('days', 1, '05:00', '2026-12-02');
  it('does nothing before the period is over', () => {
    const b = list([['a', true], ['b', false]], r);
    expect(advanceTo(b, at(2026, 12, 3, 4, 59))).toEqual({ block: b, closed: [] });
  });
  it('logs the finished period, clears the ticks and moves on', () => {
    const b = list([['a', true], ['b', false]], r);
    const { block, closed } = advanceTo(b, at(2026, 12, 3, 5, 0));
    expect(closed).toEqual([{ k: 0, start: '2026-12-02', done: 1, total: 2, ids: ['a'] }]);
    expect(block.items.every((i) => !i.done)).toBe(true);
    expect(block.repeat).toMatchObject({ k: 1, log: closed });
    expect(advanceTo(block, at(2026, 12, 3, 5, 1)).closed).toEqual([]); // applying twice is harmless
  });
  it('logs periods nobody could tick (the phone was off for days) as nothing done', () => {
    const { block, closed } = advanceTo(list([['a', true]], r), at(2026, 12, 6, 9));
    expect(closed.map((c) => [c.k, c.done])).toEqual([[0, 1], [1, 0], [2, 0], [3, 0]]);
    expect(block.repeat!.k).toBe(4);
  });
  it('ignores blank lines in the totals and keeps only the newest 400 periods', () => {
    const b = list([['a', false]], r);
    b.items.push({ id: 'blank', text: '  ', done: false });
    expect(advanceTo(b, at(2026, 12, 3, 5)).closed[0].total).toBe(1);
    const long = advanceTo(list([['a', false]], rule('days', 1, '00:00', '2020-01-01')), at(2026, 12, 3));
    expect(long.block.repeat!.log).toHaveLength(400);
  });
  it('is not touched on a list that does not repeat', () => {
    const b = list([['a', true]]);
    expect(advanceTo(b, at(2030, 1, 1)).block).toBe(b);
  });
});

describe('the attendance of periods', () => {
  const e = (k: number, done: number, total: number) => ({ k, start: '2026-12-01', done, total, ids: [] });
  it('counts complete periods, the rate and the streaks', () => {
    const s = periodStats([e(0, 3, 3), e(1, 3, 3), e(2, 1, 3), e(3, 3, 3)]);
    expect(s).toMatchObject({ periods: 4, complete: 3, streak: 1, best: 2 });
    expect(s.rate).toBeCloseTo(10 / 12);
    expect(isComplete(e(0, 0, 0))).toBe(false);
    expect(periodStats([])).toMatchObject({ periods: 0, rate: 0, streak: 0 });
  });
});

describe('reminders and reset times for the phone to wake at', () => {
  it('fires a dated reminder once, unless the item is done', () => {
    const b = list([['a', false], ['b', true]]);
    b.items[0].remind = { time: '09:00', date: '2026-12-05' };
    b.items[1].remind = { time: '09:00', date: '2026-12-05' };
    expect(remindersIn(b, at(2026, 12, 1), at(2026, 12, 10))).toEqual([{ itemId: 'a', text: 'A', at: at(2026, 12, 5, 9) }]);
    expect(remindersIn(b, at(2026, 12, 5, 9), at(2026, 12, 10))).toEqual([]);
  });
  it('repeats each period at its offset, and skips this period once the item is done', () => {
    const r = rule('weeks', 1, '00:00', '2026-11-30'); // Mondays
    const b = list([['a', false], ['b', true]], r);
    b.items[0].remind = { time: '08:00', offset: 2 }; // Wednesdays
    b.items[1].remind = { time: '08:00' }; // Mondays
    const fires = remindersIn(b, at(2026, 12, 1), at(2026, 12, 15));
    expect(fires.map((f) => [f.itemId, f.at])).toEqual([['a', at(2026, 12, 2, 8)], ['b', at(2026, 12, 7, 8)], ['a', at(2026, 12, 9, 8)], ['b', at(2026, 12, 14, 8)]]);
  });
  it('drops an offset that would land after its period ended', () => {
    const b = list([['a', false]], rule('days', 1, '00:00', '2026-12-01'));
    b.items[0].remind = { time: '08:00', offset: 3 };
    expect(remindersIn(b, at(2026, 12, 1), at(2026, 12, 20))).toEqual([]);
  });
  it('lists the coming resets', () => {
    const b = list([['a', false]], rule('days', 2, '05:00', '2026-12-01'));
    expect(resetsIn(b, at(2026, 12, 2), at(2026, 12, 9, 5))).toEqual([at(2026, 12, 3, 5), at(2026, 12, 5, 5), at(2026, 12, 7, 5), at(2026, 12, 9, 5)]);
    expect(resetsIn(list([['a', false]]), 0, 1e15)).toEqual([]);
    expect(resetsIn(b, 0, at(2100, 1, 1), 5)).toHaveLength(5);
  });
});

describe('stored data is repaired on read', () => {
  it('keeps a whole rule and a whole reminder, and drops the rest', () => {
    const good = { every: 'weeks', n: 2, at: '07:00', anchor: '2026-12-01', k: 3, log: [{ k: 1, start: '2026-12-01', done: 2, total: 3, ids: ['a'] }, { k: 1, start: '2026-12-01', done: 0, total: 3, ids: [] }, { k: 2, start: 'x', done: 1, total: 1, ids: [] }, { k: 3, start: '2026-12-01', done: 9, total: 3, ids: [] }] };
    expect(cleanRepeat(good)!.log).toHaveLength(1);
    for (const bad of [null, 5, { ...good, every: 'years' }, { ...good, n: 0 }, { ...good, n: 400 }, { ...good, at: '25:00' }, { ...good, anchor: '2026-13-01' }, { ...good, k: -1 }]) expect(cleanRepeat(bad)).toBeUndefined();
    expect(cleanRemind({ time: '09:30', offset: 2 })).toEqual({ time: '09:30', offset: 2 });
    expect(cleanRemind({ time: '09:30', date: '2026-12-05', offset: 2 })).toEqual({ time: '09:30', date: '2026-12-05' });
    for (const bad of [null, { time: '9:30' }, { time: '09:30', date: 'soon' }, { date: '2026-12-05' }, 'x']) expect(cleanRemind(bad)).toBeUndefined();
  });
  it('cleanBlock applies both to a checklist', () => {
    const raw = { id: 'c', type: 'checklist', x: 0, y: 0, w: 1, h: 1, z: 1, items: [{ id: 'a', text: 'A', done: false, remind: { time: '99:99' } }, { id: 'b', text: 'B', done: false, remind: { time: '10:00' } }], repeat: { every: 'days', n: 1, at: 'bad', anchor: '2026-12-01', k: 0, log: [] } };
    const b = cleanBlock(raw) as ChecklistBlock;
    expect(b.repeat).toBeUndefined();
    expect(b.items[0].remind).toBeUndefined();
    expect(b.items[1].remind).toEqual({ time: '10:00' });
    expect((cleanBlock({ ...raw, repeat: { every: 'days', n: 1, at: '05:00', anchor: '2026-12-01', k: 0, log: [] } }) as ChecklistBlock).repeat).toMatchObject({ n: 1, at: '05:00' });
  });
});

import { describeReminder, parseReminder } from '../src/lib/repeat';
describe('typing a reminder', () => {
  const now = new Date(2026, 11, 2, 10, 0);
  it('reads times in the usual ways', () => {
    expect(parseReminder('9:30', true, now)).toEqual({ time: '09:30' });
    expect(parseReminder('9am', true, now)).toEqual({ time: '09:00' });
    expect(parseReminder('5:15 PM', true, now)).toEqual({ time: '17:15' });
    expect(parseReminder('12am', true, now)).toEqual({ time: '00:00' });
    expect(parseReminder('12pm', true, now)).toEqual({ time: '12:00' });
    expect(parseReminder('17', true, now)).toEqual({ time: '17:00' });
  });
  it('a time alone on a list that does not repeat means the next time it is that time', () => {
    expect(parseReminder('11:00', false, now)).toEqual({ time: '11:00', date: '2026-12-02' });
    expect(parseReminder('9:00', false, now)).toEqual({ time: '09:00', date: '2026-12-03' });
  });
  it('reads days, dates and the day of a period', () => {
    expect(parseReminder('tomorrow 8am', true, now)).toEqual({ time: '08:00', date: '2026-12-03' });
    expect(parseReminder('today 18:00', false, now)).toEqual({ time: '18:00', date: '2026-12-02' });
    expect(parseReminder('2026-12-25 07:00', false, now)).toEqual({ time: '07:00', date: '2026-12-25' });
    expect(parseReminder('day 3 9am', true, now)).toEqual({ time: '09:00', offset: 2 });
    expect(parseReminder('day 1 9am', true, now)).toEqual({ time: '09:00' });
  });
  it('refuses what it does not understand', () => {
    for (const bad of ['', 'soon', '25:00', '9:75', '13pm', '0am', 'day 0 9am', 'tomorrow 2026-12-05 9am', '2026-13-40 9am']) expect(parseReminder(bad, true, now)).toBeNull();
    expect(parseReminder('day 3 9am', false, now)).toBeNull();
  });
  it('describes a reminder', () => {
    expect(describeReminder({ time: '09:00' })).toBe('each period at 09:00');
    expect(describeReminder({ time: '09:00', offset: 2 })).toBe('day 3 of each period at 09:00');
    expect(describeReminder({ time: '09:00', date: '2026-12-05' })).toBe('on 2026-12-05 at 09:00');
  });
});
