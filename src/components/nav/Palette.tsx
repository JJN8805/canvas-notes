import { COARSE } from '../../lib/touch';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { closeNav, useNav } from '../../store/nav';
import { createPage, getStorage, useNotes } from '../../store/notes';
import type { Page } from '../../types';
import { captureTo } from '../../store/capture';
import { actionMatches, quickSearch } from '../../lib/quickSearch';
import { fuzzyFilter } from '../../lib/fuzzy';
import { libraryPages } from '../../lib/pages';
import { listWorkspaces, recentStubs, searchStubs } from '../../lib/workspaces';
import { openPageAnywhere } from '../../store/workspaces';
import { openFindAll } from '../../store/findAll';
import { featureOn } from '../../store/features';
import { useFavorites } from '../../store/favorites';
import { navigate } from '../../lib/route';
import { buildCommands } from './commands';
import { askHandler, useAddons } from '../../addons/store';
import { Icon, type IconName } from '../ui/Icon';

interface Row {
  key: string;
  label: string;
  hint?: string;
  keys?: string;
  icon?: IconName;
  /** A second line: where in the page the words were found. */
  sub?: string;
  /** Rows with the same heading are listed under it. */
  group?: string;
  run: () => void;
}

/** The things people most often come to the search box to do, offered before anything is typed. */
const COMMON = ['new-page', 'quick-note', 'today'];

/** The command palette (Ctrl+P) and the search box (Ctrl+K or Ctrl+O): type to filter, Up/Down to choose, Enter to run. */
export function Palette() {
  const mode = useNav((s) => s.open);
  return mode === 'commands' || mode === 'switcher' ? <PaletteBody mode={mode} /> : null;
}

function PaletteBody({ mode }: { mode: 'commands' | 'switcher' }) {
  const pages = useNotes((s) => s.pages);
  const stars = useFavorites((s) => s.ids);
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const prevFocus = useRef<Element | null>(document.activeElement);

  const elsewhere = useNotes((s) => s.elsewhere);
  const loaded = useAddons((s) => s.loaded); // an add-on starting or stopping changes the rows
  const canAsk = mode === 'switcher' && !!askHandler();

  // Only the open workspace is in memory. The words on the pages of the others are read from storage the first time something is typed.
  const [away, setAway] = useState<Page[] | null>(null);
  const wantsAway = mode === 'switcher' && query.trim().length >= 2 && elsewhere.length > 0 && featureOn('workspaces');
  useEffect(() => {
    if (!wantsAway || away) return;
    let live = true;
    void getStorage()
      .loadAll()
      .then((all) => {
        const here = useNotes.getState().pages;
        const ids = new Set(useNotes.getState().elsewhere.map((s) => s.id));
        if (live) setAway(libraryPages(Object.fromEntries(all.pages.filter((p) => ids.has(p.id) && !here[p.id]).map((p) => [p.id, p]))));
      })
      .catch((e) => console.warn('Search of other workspaces', e));
    return () => {
      live = false;
    };
  }, [wantsAway, away]);

  const rows = useMemo<Row[]>(() => {
    if (mode === 'commands') {
      const all = buildCommands().map((c) => ({ key: c.id, label: c.title, keys: c.keys, icon: c.icon, run: c.run }));
      return fuzzyFilter(all, query, (r) => r.label);
    }
    const q = query.trim();
    const open = libraryPages(pages);
    const pageRow = (p: (typeof open)[number], sub?: string): Row => ({
      key: p.id,
      label: `${p.icon ? p.icon + ' ' : ''}${p.title || 'Untitled'}`,
      hint: stars.includes(p.id) ? 'Favorite' : p.dailyDate ? 'Journal' : p.tags.map((t) => '#' + t).join(' '),
      icon: stars.includes(p.id) ? 'star' : 'pages',
      sub,
      group: q ? 'Pages' : 'Recent pages',
      run: () => navigate({ name: 'page', id: p.id }),
    });
    // With nothing typed, starred pages come first and then the latest edited (Notion's and Linear's switchers do the same).
    const found: Row[] = q
      ? quickSearch(open, q).map((h) => pageRow(h.page, h.snippet ?? undefined))
      : [...open].sort((a, b) => Number(stars.includes(b.id)) - Number(stars.includes(a.id)) || b.updated - a.updated).slice(0, 8).map((p) => pageRow(p));
    // Pages of the other workspaces, by title (or, with nothing typed, the ones edited last); opening one switches to its workspace.
    const st = useNotes.getState();
    const names = listWorkspaces(st.workspaces, st.mainName);
    // Until their words have been read, only their titles can be searched.
    const inside = q && away ? quickSearch(away, q, 8) : null;
    const there = inside
      ? inside.map((h) => ({ id: h.page.id, title: h.page.title, icon: h.page.icon, workspace: h.page.workspace ?? '', sub: h.snippet ?? undefined }))
      : (q ? searchStubs(st.elsewhere, q) : recentStubs(st.elsewhere)).map((s) => ({ ...s, sub: undefined }));
    for (const s of there) {
      found.push({ key: 'ws-' + s.id, label: `${s.icon ? s.icon + ' ' : ''}${s.title || 'Untitled'}`, sub: s.sub, hint: names.find((w) => w.id === s.workspace)?.name ?? '', icon: 'pages', group: 'In other workspaces', run: () => void openPageAnywhere(s.id) });
    }
    if (q && names.length > 1 && featureOn('workspaces')) found.push({ key: 'find-all', label: `Search every workspace for “${q}”`, icon: 'search', group: 'In other workspaces', run: () => openFindAll(q) });
    // The same box does things: the common ones before typing, then any action whose name matches, then making something from the words.
    const commands = buildCommands().filter((c) => c.id !== 'switcher');
    const action = (c: (typeof commands)[number]): Row => ({ key: 'cmd-' + c.id, label: c.title, keys: c.keys, icon: c.icon, group: 'Actions', run: c.run });
    if (!q) found.push(...COMMON.flatMap((id) => commands.filter((c) => c.id === id)).map(action));
    else {
      found.push(...commands.filter((c) => actionMatches(c.title, q)).slice(0, 5).map(action));
      if (featureOn('canvas')) {
        found.push({ key: 'make-page', label: `New page called “${q}”`, icon: 'plus', group: 'Make something', run: () => navigate({ name: 'page', id: createPage({ title: q }).id }) });
        found.push({ key: 'make-note', label: `Save “${q}” as a quick note`, icon: 'edit', group: 'Make something', run: () => void captureTo(useNotes.getState().workspace ?? '', q) });
      }
    }
    // "Search or ask": the last row asks the question instead of opening a page, so Enter still opens the best page match.
    const ask = askHandler();
    if (ask && q) found.push({ key: 'ask-ai', label: `Ask AI: “${q}”`, icon: 'sparkle', group: 'Make something', run: () => ask(q) });
    return found;
  }, [mode, pages, query, loaded, stars, elsewhere, away]);

  useEffect(() => setSel(0), [query, mode]);
  useEffect(() => {
    listRef.current?.querySelector('.palette-row.on')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  function close() {
    closeNav();
    (prevFocus.current as HTMLElement | null)?.focus?.();
  }
  function choose(r: Row | undefined) {
    if (!r) return;
    closeNav();
    r.run();
  }

  return (
    <div className="scrim palette-scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog palette" role="dialog" aria-modal="true" aria-label={mode === 'commands' ? 'Command palette' : 'Quick switcher'}>
        <input
          autoFocus
          className="field"
          value={query}
          placeholder={mode === 'commands' ? 'Type a command…' : canAsk ? 'Search your notes, do something, or ask AI…' : 'Search your notes, or type what you want to do…'}
          aria-label={mode === 'commands' ? 'Command' : 'Page'}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              close();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, rows.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              choose(rows[sel]);
            }
          }}
        />
        <ul className="palette-list" ref={listRef} role="listbox">
          {rows.map((r, i) => (
            <Fragment key={r.key}>
              {r.group && r.group !== rows[i - 1]?.group && (
                <li className="palette-group" role="presentation">
                  {r.group}
                </li>
              )}
              <li role="option" aria-selected={i === sel} className={'palette-row' + (i === sel ? ' on' : '')} onMouseMove={() => setSel(i)} onClick={() => choose(r)}>
                {r.icon && <span className="palette-ico"><Icon name={r.icon} size={16} /></span>}
                <span className="palette-label">
                  {r.label}
                  {r.sub && <span className="palette-sub">{r.sub}</span>}
                </span>
                {r.hint && <span className="palette-hint">{r.hint}</span>}
                {r.keys && !COARSE && <span className="palette-hint">{r.keys}</span>}
              </li>
            </Fragment>
          ))}
          {rows.length === 0 && <li className="palette-empty">{mode === 'commands' ? 'No matching command' : 'Nothing found'}</li>}
        </ul>
      </div>
    </div>
  );
}
