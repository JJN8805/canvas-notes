/**
 * "Find anything" (pure): the search behind Ctrl+K. It looks at a page's title, its tags and every word on it, forgives a typo or two,
 * and says where it found the words. Every word typed must be found somewhere on the page; a title match counts for more than a word
 * buried in the text.
 */
import type { Group, Page } from '../types';
import { fuzzyScore } from './fuzzy';
import { hasFilters, parseQuery, searchPages } from './search';
import { blockPlainText } from './pageText';

export interface Hit {
  page: Page;
  /** A few words around where it was found, when the title alone does not explain the match. */
  snippet: string | null;
  score: number;
}

interface Indexed {
  title: string;
  titleWords: string[];
  text: string;
  lower: string;
  words: string[];
  tags: string[];
}

const splitWords = (s: string): string[] => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// Pages are replaced, never changed in place, so a page object's words only need working out once.
const cache = new WeakMap<Page, Indexed>();

function indexOf(p: Page): Indexed {
  let x = cache.get(p);
  if (!x) {
    const title = (p.title || 'Untitled').toLowerCase();
    const text = p.blocks.map(blockPlainText).filter(Boolean).join(' · ').replace(/\s+/g, ' ');
    const lower = text.toLowerCase();
    x = { title, titleWords: splitWords(title), text, lower, words: [...new Set(splitWords(lower))], tags: p.tags.map((t) => t.toLowerCase()) };
    cache.set(p, x);
  }
  return x;
}

/** How many single-letter slips (wrong, missing, extra or swapped letters) turn `a` into `b`, giving up beyond `max`. */
export function typos(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
      row.push(d);
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

/** Short words must be right (a slip would match half the language); from 4 letters one slip is forgiven, from 8 two. */
const allowed = (word: string) => (word.length >= 8 ? 2 : word.length >= 4 ? 1 : 0);

/** The word in `words` that the typed one was probably meant to be (also when it is still being typed), or null. */
export function closeWord(typed: string, words: readonly string[]): string | null {
  const max = allowed(typed);
  if (!max) return null;
  for (const w of words) {
    if (typos(typed, w, max) <= max) return w;
    if (w.length > typed.length && typos(typed, w.slice(0, typed.length), max) <= max) return w;
  }
  return null;
}

// Only a little before the word: a phone shows about thirty characters of this line, and the word found has to be among them.
const SNIPPET_BEFORE = 14;
const SNIPPET_AFTER = 52;

function snippetAround(text: string, at: number): string {
  let from = Math.max(0, at - SNIPPET_BEFORE);
  // Start at a whole word rather than in the middle of one.
  const space = from > 0 ? text.indexOf(' ', from - 1) : -1;
  if (space >= 0 && space < at) from = space + 1;
  const to = Math.min(text.length, at + SNIPPET_AFTER);
  return `${from > 0 ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`;
}

/**
 * The pages that match what was typed, best first. `#tag` words must be tags of the page. With nothing typed, nothing is returned
 * (the caller shows recent pages instead).
 */
export function quickSearch(pages: readonly Page[], query: string, limit = 30): Hit[] {
  const typed = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!typed.length) return [];
  const hits: Hit[] = [];
  for (const page of pages) {
    const x = indexOf(page);
    let score = 0;
    let where: number | null = null;
    const all = typed.every((word) => {
      if (word.startsWith('#') && word.length > 1) {
        const t = word.slice(1);
        if (!x.tags.some((tag) => tag.startsWith(t))) return false;
        score += 60;
        return true;
      }
      if (x.title.includes(word)) {
        score += x.title.startsWith(word) ? 130 : 100;
        return true;
      }
      if (x.tags.some((tag) => tag.includes(word))) {
        score += 50;
        return true;
      }
      const at = x.lower.indexOf(word);
      if (at >= 0) {
        score += 40;
        where ??= at;
        return true;
      }
      if (closeWord(word, x.titleWords)) {
        score += 55;
        return true;
      }
      const near = closeWord(word, x.words);
      if (near) {
        score += 15;
        where ??= x.lower.indexOf(near);
        return true;
      }
      return false;
    });
    if (all) hits.push({ page, score, snippet: where === null ? null : snippetAround(x.text, where) });
    else if (typed.length === 1) {
      // Initials and skipped letters in a title still work ("hp" finds "Holiday plans"), ranked below any real match.
      const f = fuzzyScore(typed[0], x.title);
      if (f >= 0) hits.push({ page, score: Math.min(10, f / 10), snippet: null });
    }
  }
  return hits.sort((a, b) => b.score - a.score || b.page.updated - a.page.updated).slice(0, limit);
}

/**
 * The library's search box: the exact matches it always gave (with its `#tag`, `has:` and date filters), and when there are none and the
 * words are plain, the nearest ones, so a typo does not look like a lost note.
 */
export function forgivingSearch(pages: Page[], query: string, groups: Group[] = []): Page[] {
  const exact = searchPages(pages, query, groups);
  if (exact.length || hasFilters(parseQuery(query)) || query.includes('"')) return exact;
  return quickSearch(pages, query).map((h) => h.page);
}

/** Whether an action's name answers what was typed: every typed word starts one of its words ("new pa" → "New page"). */
export function actionMatches(label: string, query: string): boolean {
  const typed = splitWords(query.toLowerCase());
  const words = splitWords(label.toLowerCase());
  return typed.length > 0 && typed.join('').length >= 2 && typed.every((t) => words.some((w) => w.startsWith(t)));
}
