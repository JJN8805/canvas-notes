/** Quick capture: a thought dropped into a workspace's Inbox page without opening that workspace. Pure: what the new note looks like and where it goes. */
import type { Block, ChecklistBlock, NoteBlock } from '../types';
import { cleanHeader } from './note';
import { DEFAULT_STICKY_COLOR, STICKY_SIZE } from './colors';
import { newId, textToHtml } from './util';

export const INBOX_TITLE = 'Inbox';
const GAP = 20;
const MAX_CAPTURE = 2000;

/** What was typed, trimmed and cut to a sensible length ('' = nothing to add). */
export const cleanCapture = (text: unknown): string => (typeof text === 'string' ? text.trim().slice(0, MAX_CAPTURE) : '');

/** What a captured note may ask for besides its words (all optional; a widget fills them in). */
export interface CaptureOptions {
  /** A title: shown as the note's header row. Ignored for a checklist. */
  title?: string;
  /** Put it on this page instead of the Inbox (the page decides which workspace). */
  page?: string;
  /** One to-do item per line instead of a sticky note. */
  checklist?: boolean;
}

/** A title as one trimmed line, or '' (the header's own rules: one line, at most 200 characters). */
export const cleanTitle = (v: unknown): string => (typeof v === 'string' ? cleanHeader(v) ?? '' : '');

const MAX_ITEMS = 100;
const MAX_ITEM = 300;

/** The lines of typed text as list items (blank lines left out, a leading `- `, `* ` or `[ ] ` dropped), at most 100 of 300 characters. */
export function captureItems(text: string): string[] {
  return cleanCapture(text)
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]\s+|\[[ xX]?\]\s*)/, '').trim().slice(0, MAX_ITEM))
    .filter(Boolean)
    .slice(0, MAX_ITEMS);
}

/** A checklist box under the others, one item per line. */
export function captureChecklist(existing: readonly Block[], text: string): ChecklistBlock {
  const z = existing.reduce((m, b) => Math.max(m, b.z), 0) + 1;
  const bottom = existing.reduce((m, b) => Math.max(m, b.y + b.h), -GAP);
  const items = captureItems(text).map((t) => ({ id: newId(), text: t, done: false }));
  return { id: newId(), type: 'checklist', x: 0, y: bottom + GAP, w: 288, h: 48 + items.length * 26, z, items };
}

/** The box a capture makes: a checklist or a sticky note (with its title as the header when there is one). */
export function captureBox(existing: readonly Block[], text: string, o: CaptureOptions = {}): Block {
  if (o.checklist && captureItems(text).length) return captureChecklist(existing, text);
  const note = captureBlock(existing, text);
  const title = cleanTitle(o.title);
  return title ? { ...note, header: title } : note;
}

/** A sticky note holding the text, placed in a column under the boxes the Inbox already has (so notes never land on top of each other). */
export function captureBlock(existing: readonly Block[], text: string, newestOnTop = false): NoteBlock {
  const z = existing.reduce((m, b) => Math.max(m, b.z), 0) + 1;
  const bottom = existing.reduce((m, b) => Math.max(m, b.y + b.h), -GAP);
  return { id: newId(), type: 'note', style: 'sticky', x: 0, y: newestOnTop ? 0 : bottom + GAP, w: STICKY_SIZE, h: STICKY_SIZE, z, html: textToHtml(cleanCapture(text)), tint: DEFAULT_STICKY_COLOR };
}
