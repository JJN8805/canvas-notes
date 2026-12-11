/**
 * Where you are in your own trail through the app (pure), so Back and Forward can be shown only when they lead somewhere. Every history
 * entry the app makes is numbered; a hash change onto a numbered entry is a step back or forward, one without a number is a new place.
 */
export interface Trail {
  index: number;
  max: number;
}

export const START: Trail = { index: 0, max: 0 };

/** The trail after arriving somewhere whose history entry carries `stored` (undefined or junk = a new place). `write` is the number to stamp on it. */
export function arrive(t: Trail, stored: unknown): { trail: Trail; write: number | null } {
  if (typeof stored === 'number' && Number.isInteger(stored) && stored >= 0) return { trail: { index: stored, max: Math.max(t.max, stored) }, write: null };
  const index = t.index + 1;
  return { trail: { index, max: index }, write: index }; // going somewhere new drops what was ahead
}

export const canBack = (t: Trail) => t.index > 0;
export const canForward = (t: Trail) => t.index < t.max;
