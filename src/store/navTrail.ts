/** Keeps the trail (lib/navStack.ts) in step with the window's history. Back and Forward are the history's own. */
import { create } from 'zustand';
import { arrive, START, type Trail } from '../lib/navStack';

export const useTrail = create<Trail>(() => START);

const KEY = 'cnStep';
const stored = (): unknown => (window.history.state as Record<string, unknown> | null)?.[KEY];
const stamp = (n: number) => window.history.replaceState({ ...(window.history.state ?? {}), [KEY]: n }, '');

if (typeof window !== 'undefined' && window.history) {
  // A reload keeps the entry's number, so the trail carries on from there.
  const first = stored();
  if (typeof first === 'number') useTrail.setState(arrive(START, first).trail);
  else stamp(0);
  window.addEventListener('hashchange', () => {
    const { trail, write } = arrive(useTrail.getState(), stored());
    if (write !== null) stamp(write);
    useTrail.setState(trail);
  });
}

export const goBack = () => window.history.back();
export const goForward = () => window.history.forward();
