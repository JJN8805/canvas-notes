import { describe, expect, it } from 'vitest';
import { addedItemId, applyAdd, applyToggle, buildSnapshot, parseActions } from '../src/lib/homeWidgets';
import { dateKey } from '../src/lib/daily';
import type { Block, Page } from '../src/types';

const list = (id: string, items: [string, string, boolean][], extra: object = {}): Block => ({ id, type: 'checklist', x: 0, y: 0, w: 200, h: 50, z: 1, items: items.map(([i, text, done]) => ({ id: i, text, done })), ...extra }) as Block;
const page = (id: string, title: string, blocks: Block[], extra: Partial<Page> = {}): Page => ({ id, title, groupId: null, tags: [], blocks, arrows: [], created: 1, updated: 1, rev: 1, sheet: null, ...extra });
const at = Date.now();
const today = dateKey();
let n = 0;
const mk = () => 'new' + ++n;

describe('what the widgets show', () => {
  const pages = [
    page('p1', 'Shopping', [list('c1', [['a', 'Milk', false], ['b', 'Eggs', true], ['e', '   ', false]])], { updated: 5 }),
    page('p2', 'Work', [list('c2', [['c', 'Report', false]]), list('c3', [])], { updated: 9, workspace: 'w1' }),
    page('p3', 'Old', [list('c4', [['d', 'Gone', false]])], { archived: true }),
    page('t', 'Template', [list('c5', [['f', 'x', false]])], { kind: 'template' }),
  ];
  const s = buildSnapshot(pages, new Map([['', 'Main'], ['w1', 'Study']]));
  it('puts every open to-do in one list, newest page first, leaving out archived pages, templates and blank lines', () => {
    expect(s.lists[0]).toMatchObject({ id: 'today', items: [{ ref: 'p2|c2|c', text: 'Report', from: 'Work · Study' }, { ref: 'p1|c1|a', text: 'Milk', from: 'Shopping · Main' }] });
  });
  it('lists each checklist, numbering a page that has several', () => {
    expect(s.lists.slice(1).map((l) => l.title)).toEqual(['Work · Study (1)', 'Work · Study (2)', 'Shopping · Main']);
    expect(s.lists.find((l) => l.id === 'p1|c1')!.items).toHaveLength(2);
  });
  it('gives the words of pages', () => {
    expect(s.pages.map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(s.pages[1].text).toContain('Milk');
  });
});

describe('what comes back from a widget is checked', () => {
  it('keeps good actions and rejects the rest', () => {
    const raw = JSON.stringify([
      { id: 'a1', at: 1, type: 'toggle', ref: 'p|b|i', done: true },
      { id: 'a2', type: 'add', list: 'today', text: ' two\nlines ' },
      { id: 'a3', type: 'capture', text: 'note' },
      { id: 'a4', type: 'open', page: 'p1' },
      { id: 'a5', type: 'add', list: '../x|y', text: 'bad list' },
      { id: 'a6', type: 'toggle', ref: 'p|b|<i>', done: true },
      { id: 'a7', type: 'open', page: 'javascript:alert(1)' },
      { id: 'a8', type: 'delete', page: 'p1' },
      { id: '../../etc', type: 'capture', text: 'x' },
      { id: 'a9', type: 'capture', text: '   ' },
      null,
    ]);
    const r = parseActions(raw);
    expect(r.actions.map((a) => a.id)).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(r.actions[1]).toMatchObject({ text: 'two lines' });
    expect(r.rejected).toEqual(['a5', 'a6', 'a7', 'a8', 'a9']);
  });
  it('survives garbage', () => {
    for (const bad of ['', 'not json', '{}', 'null', 12]) expect(parseActions(bad).actions).toEqual([]);
  });
});

describe('applying a tick', () => {
  const toggle = (itemId: string, done: boolean, when = at) => ({ id: 'x', at: when, type: 'toggle' as const, itemId, done });
  const p = page('p1', 'S', [list('c1', [['a', 'Milk', false]])]);
  it('ticks the item wherever it is, and does nothing the second time or for a missing item', () => {
    const next = applyToggle([p], toggle('a', true), today)!;
    expect((next.blocks[0] as Extract<Block, { type: 'checklist' }>).items[0].done).toBe(true);
    expect(applyToggle([next], toggle('a', true), today)).toBeNull();
    expect(applyToggle([p], toggle('zzz', true), today)).toBeNull();
  });
  it("does not count yesterday's tick on a daily-tracked list", () => {
    const daily = page('p2', 'Habits', [list('c1', [['a', 'Run', false]], { track: { start: today, day: today, log: {}, first: {} } })]);
    expect(applyToggle([daily], toggle('a', true, at - 3 * 86400000), today)).toBeNull();
    expect(applyToggle([daily], toggle('a', true), today)).not.toBeNull();
  });
});

describe('applying a new to-do', () => {
  const add = (listId: string, id = 'abc-def') => ({ id, at, type: 'add' as const, list: listId, text: 'Bread' });
  const p = page('p1', 'S', [list('c1', [['a', 'Milk', false]])]);
  const items = (pg: Page, k = 0) => (pg.blocks[k] as Extract<Block, { type: 'checklist' }>).items;
  it('adds to its list once, with the id the widget already showed', () => {
    const r = applyAdd([p], add('p1|c1'), '', mk)!;
    expect(items(r.page).map((i) => [i.id, i.text])).toEqual([['a', 'Milk'], [addedItemId('abc-def'), 'Bread']]);
    expect(applyAdd([r.page], add('p1|c1'), '', mk)).toBeNull();
  });
  it('makes an Inbox for the combined list or a list that is gone, then keeps using it', () => {
    const first = applyAdd([p], add('today', 'one'), 'w1', mk)!;
    expect(first.created).toBe(true);
    expect(first.page).toMatchObject({ title: 'Inbox', workspace: 'w1' });
    const second = applyAdd([p, first.page], add('gone|gone', 'two'), 'w1', mk)!;
    expect(second.created).toBe(false);
    expect(second.page.id).toBe(first.page.id);
    expect(items(second.page)).toHaveLength(2);
  });
  it('adds a list to an Inbox that only has notes', () => {
    const inbox = page('in', 'Inbox', [{ id: 'n', type: 'note', style: 'text', x: 40, y: 40, w: 200, h: 100, z: 1, html: '<p>hi</p>' } as Block]);
    const r = applyAdd([inbox], add('today'), '', mk)!;
    expect(r.page.blocks).toHaveLength(2);
    expect(r.page.blocks[1].y).toBeGreaterThan(140);
  });
});

import { REMIND_DAYS } from '../src/lib/homeWidgets';
import { startRepeat } from '../src/lib/repeat';

describe('reminders, resets and ticks across a period boundary', () => {
  const DAY = 86_400_000;
  const now = new Date(2026, 11, 2, 10, 0).getTime();
  const rep = (extra = {}) => ({ every: 'days' as const, n: 1, at: '05:00', anchor: '2026-12-01', k: 1, log: [], ...extra });
  const withRemind = (done = false): Block => {
    const b = list('c1', [['a', 'Water', done], ['b', 'Walk', false]], { repeat: rep() }) as Block & { items: { remind?: unknown }[] };
    b.items[0].remind = { time: '08:00' };
    return b;
  };
  it('puts the coming reminders and resets in the snapshot, soonest first, for the phone to wake at', () => {
    const s = buildSnapshot([page('p1', 'Habits', [withRemind()])], new Map(), now);
    expect(s.reminders[0]).toMatchObject({ ref: 'p1|c1|a', text: 'Water', from: 'Habits', at: new Date(2026, 11, 3, 8, 0).getTime() });
    expect(s.reminders[0].id).toBe(`p1|c1|a@${s.reminders[0].at}`);
    expect(s.reminders.every((r) => r.at > now && r.at <= now + REMIND_DAYS * DAY)).toBe(true);
    expect(s.reminders).toHaveLength(REMIND_DAYS);
    expect(s.resets[0]).toEqual({ list: 'p1|c1', at: new Date(2026, 11, 3, 5, 0).getTime() });
    expect(buildSnapshot([page('p1', 'Plain', [list('c', [['a', 'x', false]])])], new Map(), now)).toMatchObject({ reminders: [], resets: [] });
  });
  it('leaves out reminders and resets of archived pages and templates, and keeps no more than the limits', () => {
    const s = buildSnapshot([page('p1', 'Old', [withRemind()], { archived: true }), page('t', 'T', [withRemind()], { kind: 'template' })], new Map(), now);
    expect(s.reminders).toEqual([]);
    expect(s.resets).toEqual([]);
  });
  it('a tick made after the boundary closes the old period first, so it counts in the new one', () => {
    const p = page('p1', 'Habits', [list('c1', [['a', 'Water', true], ['b', 'Walk', false]], { repeat: startRepeat('days', 1, '05:00', new Date(2026, 11, 1)) })]);
    const tick = { id: 'x', at: new Date(2026, 11, 2, 7, 0).getTime(), type: 'toggle' as const, itemId: 'b', done: true };
    const saved = applyToggle([p], tick, '2026-12-02')!;
    const b = saved.blocks[0] as unknown as { items: { id: string; done: boolean }[]; repeat: { k: number; log: { done: number; ids: string[] }[] } };
    expect(b.repeat.log).toMatchObject([{ done: 1, ids: ['a'] }]); // yesterday's tick was logged
    expect(b.items.map((i) => [i.id, i.done])).toEqual([['a', false], ['b', true]]); // the new tick is in the new period
    expect(b.repeat.k).toBe(1);
  });
  it('a tick made before the boundary stays in the old period and is logged when the period closes', () => {
    const p = page('p1', 'Habits', [list('c1', [['a', 'Water', false]], { repeat: startRepeat('days', 1, '05:00', new Date(2026, 11, 1)) })]);
    const saved = applyToggle([p], { id: 'x', at: new Date(2026, 11, 2, 4, 0).getTime(), type: 'toggle', itemId: 'a', done: true }, '2026-12-02')!;
    expect((saved.blocks[0] as unknown as { items: { done: boolean }[] }).items[0].done).toBe(true);
  });
  it('ignores a tick from a period that was already closed', () => {
    const p = page('p1', 'Habits', [list('c1', [['a', 'Water', false]], { repeat: rep({ k: 3 }) })]);
    expect(applyToggle([p], { id: 'x', at: new Date(2026, 11, 2, 7, 0).getTime(), type: 'toggle', itemId: 'a', done: true }, '2026-12-04')).toBeNull();
  });
});

describe('what a widget note may ask for', () => {
  it('keeps a title, a chosen page and checklist mode, and repairs the rest', () => {
    const { actions } = parseActions([
      { id: 'a1', at: 1, type: 'capture', text: 'hello', title: '  A   title ', page: 'p1', checklist: true },
      { id: 'a2', at: 1, type: 'capture', text: 'plain', title: 5, page: '../etc', checklist: 'yes' },
    ]);
    expect(actions[0]).toMatchObject({ type: 'capture', text: 'hello', title: 'A title', page: 'p1', checklist: true });
    expect(actions[1]).toEqual({ id: 'a2', at: 1, type: 'capture', text: 'plain' });
  });
});

describe('a box made into a widget', () => {
  const note = (id: string, html: string, extra: object = {}): Block => ({ id, type: 'note', style: 'sticky', x: 0, y: 0, w: 200, h: 100, z: 1, html, ...extra }) as Block;
  const p = page('p1', 'Trip', [note('n1', '<p>Passport</p>', { header: 'Pack' }), note('n2', '<p>x</p>', { style: 'code', code: 'x' }), list('c1', [['a', 'Milk', false]])]);
  it('publishes the words of the chosen note boxes only, titled by the note header or the page', () => {
    const s = buildSnapshot([p], new Map(), Date.now(), ['p1|n1', 'p1|n2', 'p1|c1', 'p1|missing', 'gone|n1']);
    expect(s.notes).toEqual([{ id: 'p1|n1', title: 'Pack', text: 'Passport' }]); // the header is the title, not repeated in the words
  });
  it('says which boxes can be a widget', async () => {
    const { widgetKindOf } = await import('../src/lib/homeWidgets');
    expect(widgetKindOf(note('a', ''))).toBe('note');
    expect(widgetKindOf(note('a', '', { style: 'code' }))).toBeNull();
    expect(widgetKindOf(note('a', '', { doc: { size: 'a4' } }))).toBeNull();
    expect(widgetKindOf(list('c', []))).toBe('list');
    expect(widgetKindOf({ id: 'i', type: 'table', x: 0, y: 0, w: 1, h: 1, z: 1, rows: [['']] } as Block)).toBeNull();
  });
});
