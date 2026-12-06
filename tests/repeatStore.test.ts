import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/store/ui', () => ({ toast: () => {}, ask: async () => null, confirmDanger: async () => true, openMenu: () => {}, useUi: { getState: () => ({}) } }));

import { closeDuePeriods, setReminder, setRepeat } from '../src/store/repeat';
import { createPage, ensureAttendancePage, refreshAttendanceOnce, setHeatmapWriter, useNotes } from '../src/store/notes';
import { startRepeat } from '../src/lib/repeat';
import type { ChecklistBlock } from '../src/types';

const st = () => useNotes.getState();
const listOf = (pageId: string) => st().pages[pageId].blocks.find((b) => b.type === 'checklist') as ChecklistBlock;

beforeEach(() => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  useNotes.setState({ filter: { kind: 'all' }, pages: {}, groups: [], cardFolders: [] });
  setHeatmapWriter(async () => 'img');
});

function pageWithList() {
  const block = { id: 'c1', type: 'checklist', x: 0, y: 0, w: 200, h: 80, z: 1, items: [{ id: 'a', text: 'Water', done: true }, { id: 'b', text: 'Walk', done: false }] };
  return createPage({ title: 'Habits', blocks: [block as never] });
}

describe('a list that clears itself', () => {
  it('logs the finished period and clears the ticks', () => {
    const p = pageWithList();
    setRepeat(p.id, 'c1', startRepeat('days', 1, '05:00', new Date(Date.now() - 3 * 86_400_000)));
    expect(closeDuePeriods(Date.now())).toBe(1);
    const b = listOf(p.id);
    expect(b.items.every((i) => !i.done)).toBe(true);
    expect(b.repeat!.log[0]).toMatchObject({ done: 1, total: 2, ids: ['a'] });
    expect(b.repeat!.k).toBeGreaterThanOrEqual(2);
    expect(closeDuePeriods(Date.now())).toBe(0); // nothing more to do
  });
  it('leaves a list whose period is still running, and a list with no rule', () => {
    const p = pageWithList();
    expect(closeDuePeriods()).toBe(0);
    setRepeat(p.id, 'c1', startRepeat('weeks', 1, '05:00'));
    expect(closeDuePeriods()).toBe(0);
    expect(listOf(p.id).items[0].done).toBe(true);
  });
  it('can be switched off, and a reminder set and removed', () => {
    const p = pageWithList();
    setRepeat(p.id, 'c1', startRepeat('days', 1, '05:00'));
    setReminder(p.id, 'c1', 'b', { time: '09:00' });
    expect(listOf(p.id).items[1].remind).toEqual({ time: '09:00' });
    setReminder(p.id, 'c1', 'b', null);
    expect(listOf(p.id).items[1].remind).toBeUndefined();
    setRepeat(p.id, 'c1', null);
    expect(listOf(p.id).repeat).toBeUndefined();
  });
});

describe('copying a repeating list', () => {
  it('keeps the schedule but starts with no log of finished periods', async () => {
    const { duplicateBlocks } = await import('../src/store/notes');
    const p = pageWithList();
    setRepeat(p.id, 'c1', { ...startRepeat('days', 1, '05:00', new Date(Date.now() - 3 * 86_400_000)) });
    closeDuePeriods();
    expect(listOf(p.id).repeat!.log.length).toBeGreaterThan(0);
    duplicateBlocks(p.id, ['c1']);
    const lists = st().pages[p.id].blocks.filter((b) => b.type === 'checklist') as ChecklistBlock[];
    expect(lists).toHaveLength(2);
    const copy = lists.find((b) => b.id !== 'c1')!;
    expect(copy.repeat).toMatchObject({ every: 'days', n: 1, at: '05:00' });
    expect(copy.repeat!.log).toEqual([]);
    expect(lists.find((b) => b.id === 'c1')!.repeat!.log.length).toBeGreaterThan(0); // the original keeps its own
  });
});

describe('the attendance page of a repeating list', () => {
  it('updates itself when a period closes', async () => {
    const p = pageWithList();
    setRepeat(p.id, 'c1', startRepeat('days', 1, '05:00', new Date(Date.now() - 3 * 86_400_000)));
    const id = ensureAttendancePage(p.id, 'c1')!;
    await refreshAttendanceOnce(id);
    const rowsOf = () => {
      const t = st().pages[id].blocks.find((b) => b.type === 'table');
      return t && t.type === 'table' ? t.rows.length : 0;
    };
    const before = rowsOf(); // only the header: nothing has closed yet
    expect(closeDuePeriods()).toBe(1);
    await new Promise((r) => setTimeout(r, 900)); // the page rewrites itself a moment after the change
    expect(rowsOf()).toBeGreaterThan(before);
  });

  it('is made with one row per finished period', async () => {
    const p = pageWithList();
    setRepeat(p.id, 'c1', startRepeat('days', 1, '05:00', new Date(Date.now() - 3 * 86_400_000)));
    closeDuePeriods();
    const id = ensureAttendancePage(p.id, 'c1')!;
    expect(id).toBeTruthy();
    await refreshAttendanceOnce(id);
    const table = st().pages[id].blocks.find((b) => b.type === 'table');
    expect(table && table.type === 'table' && table.rows[0]).toEqual(['Period starting', 'Done', 'Of', 'Rate']);
    expect(table && table.type === 'table' && table.rows.length).toBeGreaterThanOrEqual(3);
    expect(table && table.type === 'table' && table.rows.some((r) => r[1] === '1' && r[2] === '2' && r[3] === '50%')).toBe(true);
    const intro = st().pages[id].blocks.find((b) => b.type === 'note');
    expect(intro && intro.type === 'note' && intro.html).toContain('clears itself every day at 05:00');
  });
});
