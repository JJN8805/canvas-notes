import { describe, expect, it } from 'vitest';
import { arrive, canBack, canForward, START } from '../src/lib/navStack';

describe('the trail behind Back and Forward', () => {
  it('has nowhere to go at the start', () => {
    expect(canBack(START)).toBe(false);
    expect(canForward(START)).toBe(false);
  });
  it('numbers each new place, and knows after a step back that Forward leads somewhere', () => {
    const a = arrive(START, undefined);
    expect(a).toEqual({ trail: { index: 1, max: 1 }, write: 1 });
    const b = arrive(a.trail, undefined).trail;
    const back = arrive(b, 1);
    expect(back).toEqual({ trail: { index: 1, max: 2 }, write: null });
    expect(canForward(back.trail)).toBe(true);
    expect(arrive(back.trail, 2).trail).toEqual({ index: 2, max: 2 });
  });
  it('drops what was ahead when you go somewhere new from the middle', () => {
    const t = { index: 1, max: 4 };
    expect(arrive(t, undefined).trail).toEqual({ index: 2, max: 2 });
  });
  it('treats junk in the history entry as a new place', () => {
    for (const junk of [null, 'x', -1, 1.5, {}]) expect(arrive(START, junk).write).toBe(1);
  });
});
