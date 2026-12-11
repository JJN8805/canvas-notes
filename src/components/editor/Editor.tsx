import { BackForward } from '../ui/BackForward';
import { isJournalPage } from '../../lib/journal';
import { openJournal } from '../../store/journal';
import { addCardBox, createCard } from '../../store/cards';
import { openCard } from '../../store/cardView';
import { cardLabel } from '../../lib/cards';
import { usePhone } from '../ui/usePhone';
import type { MenuItem } from '../../store/ui';
import { openAddonPanel, pageAppView, useAddons } from '../../addons/store';
import { pageApp } from '../../lib/office/app';
import { useFeature, useFeatures } from '../../store/features';
import { isFeatureOn, type FeatureId } from '../../lib/features';
import type { AddOnId } from '../../addons/types';
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { backlinksOf } from '../../lib/links';
import { flushSync } from 'react-dom';
import { useEditorState, type Editor as TipTapEditor } from '@tiptap/react';
import type { AddKind } from '../../types';
import { navigate } from '../../lib/route';
import { attendanceLink } from '../../lib/attendance';
import { cardsOf, isCard, isTemplate, libraryPages } from '../../lib/pages';
import { STICKY_SIZE } from '../../lib/colors';
import { MOD_LABEL, normTag } from '../../lib/util';
import {
  addBlock,
  createGroup,
  flushPage,
  getStorage,
  growPage,
  history,
  mutatePage,
  redo,
  refreshAttendance,
  rolloverTracked,
  saveAsTemplate,
  setFilter,
  setPageGroup,
  setDrawingBehind,
  setPageSize,
  undo,
  useNotes,
} from '../../store/notes';
import { addImages } from '../../store/images';
import { addAudio, addMediaFiles } from '../../store/media';
import { canRecord, startRecording, type Recording } from '../../lib/recorder';
import { formatDuration } from '../../lib/media';
import { canvasApi, freshText, resetCanvas, setHand, setSelectMode, setSelected, useCanvas } from '../../store/canvas';
import { ask, dismissToastsOwnedBy, openMenu, toast } from '../../store/ui';
import { setMinimap, usePrefs } from '../../store/prefs';
import { EXPORT_ITEMS } from '../../export/export';
import { groupTree } from '../../lib/groups';
import { Icon } from '../ui/Icon';
import { Canvas } from './Canvas';
import { HistoryPanel } from './HistoryPanel';
import { openNav } from '../../store/nav';
import { DrawOverlay } from './DrawOverlay';
import { closeDraw, toggleDraw, useDraw } from '../../store/draw';
import { openTidy } from '../../store/tidy';
import { liveDrawing } from '../../lib/drawing';
import { SlashMenu } from './SlashMenu';
import { useTyping } from './useTyping';
import { setTouchDock } from '../../store/touchDock';
import { archivePage, restorePage } from '../../store/archive';
import { canArchive, isArchived } from '../../lib/pages';
import { openSlash } from '../../store/slash';
import { COARSE } from '../../lib/touch';
import { choosePageIcon } from '../../store/pageIcon';
import { toggleStar, useFavorites } from '../../store/favorites';
import { setFocusMode, toggleFocusMode, useFocusMode } from '../../store/focusMode';
import { TidyDialog } from './TidyDialog';
import { useWorkspaceList } from '../../store/workspaces';
import { workspaceMoveItems } from '../library/workspaceMenu';

/**
 * A page. `variant: 'journal'` is the page of a day inside the Journal's book: the book supplies the date and the way back, so the
 * header is cut down to undo, redo, outline, history, the assistant and export.
 */
export function Editor({ pageId, variant = 'page' }: { pageId: string; variant?: 'page' | 'journal' }) {
  const exists = useNotes((s) => !!s.pages[pageId]);
  const template = useNotes((s) => isTemplate(s.pages[pageId] ?? {}));
  // A card is its own kind of item, not a page: an address that points at one goes to the Cards gallery instead.
  const asCard = useNotes((s) => isCard(s.pages[pageId] ?? {}));
  // A day's page is read in the Journal: an address that points at one opens the book at that day instead.
  const journalDay = useNotes((s) => {
    const p = s.pages[pageId];
    return p && isJournalPage(p) ? (p.dailyDate as string) : null;
  });
  const journalOn = useFeature('journal');

  useEffect(() => {
    resetCanvas();
    return () => {
      void flushPage(pageId);
      closeDraw();
      resetCanvas();
      dismissToastsOwnedBy(pageId); // an Undo for this page must not stay on screen after leaving it
    };
  }, [pageId]);

  // A day's page opens in the Journal, unless the Journal is switched off: then it is an ordinary page.
  const redirect = variant === 'page' && !!journalDay && journalOn;
  useEffect(() => {
    if (asCard) setFilter({ kind: 'cards' });
    if (redirect && journalDay) openJournal(journalDay);
    else if (!exists || asCard) navigate({ name: 'library' });
  }, [exists, asCard, redirect, journalDay]);

  // Start a new day for tracked checklists, and keep an attendance page current, while this page is open
  // (on opening, when the window comes back, and each minute so a page left open past midnight rolls over).
  useEffect(() => {
    const tick = () => {
      rolloverTracked(pageId);
      void refreshAttendance(pageId);
    };
    tick();
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [pageId]);

  const app = useNotes((s) => pageApp(s.pages[pageId]));
  useAddons((s) => s.loaded); // a Workspace page changes how it looks when the add-on starts or stops
  const view = pageAppView(app);
  const focusOn = useFocusMode((s) => s.on) && variant === 'page';
  const typing = useTyping(COARSE);
  const oneSelected = useCanvas((s) => s.selected.length === 1);
  useEffect(() => () => setFocusMode(false), [pageId]); // leaving a page leaves focus mode
  // After every hook: the page can disappear while it is open (moved to another workspace, deleted elsewhere), and a hook below a
  // return would then be skipped ("Rendered fewer hooks than expected").
  if (!exists || asCard || redirect) return null;
  return (
    <div className={'editor' + (focusOn ? ' focus-mode' : '') + (typing ? ' typing' : '') + (COARSE && oneSelected ? ' has-sel' : '')}>
      {focusOn && (
        <button className="focus-exit" onClick={toggleFocusMode} title={`Leave focus mode (${MOD_LABEL}+Shift+F)`}>
          Leave focus mode
        </button>
      )}
      <EditorHeader pageId={pageId} compact={variant === 'journal'} />
      {template && variant === 'page' && <TemplateBanner />}
      <div className="ed-body">
        {view?.Screen ? (
          <view.Screen pageId={pageId} />
        ) : (
          <>
            <Canvas pageId={pageId} />
            <DrawOverlay pageId={pageId} />
            <AddToolbar pageId={pageId} />
            <FormatBar pageId={pageId} insert />
            <ZoomControls />
            <SlashMenu pageId={pageId} />
            {COARSE && <div className="touch-dock" ref={setTouchDock} />}
          </>
        )}
        {view?.Extras && <view.Extras pageId={pageId} />}
        <AddonPanel key={pageId} pageId={pageId} />
      </div>
      <TidyDialog />
    </div>
  );
}

/** The open add-on's side panel, if any. It starts fresh on each page, so a chat is forgotten when you leave the page. */
function AddonPanel({ pageId }: { pageId: string }) {
  const loaded = useAddons((s) => s.loaded);
  const open = useAddons((s) => s.panel);
  const Panel = open ? loaded[open]?.Panel : undefined;
  return Panel ? <Panel pageId={pageId} onClose={() => openAddonPanel(null)} /> : null;
}

/** Shown while a template is open, so it can't be mistaken for a page. */
function TemplateBanner() {
  return (
    <div className="tpl-banner" role="status">
      <strong>Editing template</strong>
      <span>Changes only affect new pages made from it. Pages you already made are not changed.</span>
      <button
        className="btn"
        onClick={() => {
          setFilter({ kind: 'templates' });
          navigate({ name: 'library' });
        }}
      >
        Done
      </button>
    </div>
  );
}

/* ---------------- Header ---------------- */

/** Pages that mention this one as [[its title]]. Hidden when there are none. Worked out from the pages themselves, so it is always current. */
function Backlinks({ pageId }: { pageId: string }) {
  const pages = useDeferredValue(useNotes((s) => s.pages)); // worked out after typing settles, so a keystroke never waits for it
  const links = useMemo(() => backlinksOf(pageId, pages), [pageId, pages]);
  if (!links.length) return null;
  return (
    <button
      className="btn ed-backlinks"
      onClick={(e) =>
        openMenu(e.currentTarget, [
          { heading: 'Linked from' },
          ...links.map((l) => ({ label: l.title, action: () => navigate({ name: 'page', id: l.pageId }) })),
        ])
      }
    >
      <Icon name="link" size={16} />
      Linked from {links.length}
    </button>
  );
}

function EditorHeader({ pageId, compact = false }: { pageId: string; compact?: boolean }) {
  const title = useNotes((s) => s.pages[pageId]?.title ?? '');
  const groupId = useNotes((s) => s.pages[pageId]?.groupId ?? null);
  const blockCount = useNotes((s) => s.pages[pageId]?.blocks.length ?? 0);
  const groups = useNotes((s) => s.groups);
  const template = useNotes((s) => isTemplate(s.pages[pageId] ?? {}));
  const attendance = useNotes((s) => !!attendanceLink(s.pages[pageId] ?? { blocks: [] }));
  useNotes((s) => s.historyVersion); // re-render when undo/redo availability changes
  const canUndo = history.canUndo(pageId);
  const canRedo = history.canRedo(pageId);
  const titleRef = useRef<HTMLInputElement>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [more, setMore] = useState(false); // phone: the rest of the header's controls, folded away until asked for
  const sheet = useNotes((s) => s.pages[pageId]?.sheet ?? null);
  const app = useNotes((s) => pageApp(s.pages[pageId]));
  const groupsOn = useFeature('groups');
  const tagsOn = useFeature('tags');
  const linksOn = useFeature('links');
  const templatesOn = useFeature('templates');
  const spaceOn = useFeature('space');
  const canvasOn = useFeature('canvas');
  const archiveOn = useFeature('archive');
  const canArch = useNotes((s) => !!s.pages[pageId] && canArchive(s.pages[pageId]));
  const archived = useNotes((s) => !!s.pages[pageId] && isArchived(s.pages[pageId]));
  const wsOn = useFeature('workspaces');
  const wsCount = useWorkspaceList().length;
  const addons = useAddons((s) => s.loaded);
  const openAddon = useAddons((s) => s.panel);
  const phone = usePhone();

  useEffect(() => {
    if (!compact && !title && !blockCount) titleRef.current?.focus();
    // only on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveTemplate = async () => {
    const name = await ask({ title: 'Save as template', initial: title, okLabel: 'Save template', placeholder: 'Template name', text: 'New pages made from it are independent copies.' });
    if (name !== null && saveAsTemplate(pageId, name)) toast(`Saved template “${name.trim() || title || 'Untitled template'}”`);
  };
  const sizeItems = (): MenuItem[] => {
    const landscape = !!sheet && sheet.w > sheet.h;
    return [
      { heading: 'Page size' },
      { label: 'Portrait page', check: !!sheet && !landscape, action: () => setPageSize(pageId, 'portrait') },
      { label: 'Landscape page', check: landscape, action: () => setPageSize(pageId, 'landscape') },
      { label: 'Infinite page', check: !sheet, action: () => setPageSize(pageId, 'infinite') },
      ...(sheet
        ? [
            { separator: true as const },
            { label: 'Add room below', action: () => growPage(pageId, 'down') },
            { label: 'Add room to the right', action: () => growPage(pageId, 'right') },
          ]
        : []),
      { separator: true as const },
      { label: 'Tidy layout…', action: () => openTidy(pageId) },
      ...(liveDrawing(useNotes.getState().pages[pageId]?.drawing)
        ? [
            { separator: true as const },
            { heading: 'Drawing' },
            { label: 'In front of the boxes', check: !useNotes.getState().pages[pageId]?.drawing?.behind, action: () => setDrawingBehind(pageId, false) },
            { label: 'Behind all the boxes', check: !!useNotes.getState().pages[pageId]?.drawing?.behind, action: () => setDrawingBehind(pageId, true) },
          ]
        : []),
    ];
  };
  const archiveNow = () => {
    if (archived) restorePage(pageId);
    else if (archivePage(pageId)) navigate({ name: 'library' });
  };
  const wsItems = (): MenuItem[] => workspaceMoveItems([pageId], () => navigate({ name: 'library' })).slice(0, -1);
  const canSize = app !== 'doc' && app !== 'sheet' && app !== 'script'; // free-canvas pages and slides: a script, document or sheet has no canvas to size or see in 3D
  const canSpace = canSize && spaceOn;
  const showTemplate = !template && !compact && templatesOn;
  const showWs = wsOn && wsCount > 1 && canArch && !template;
  const showArchive = archiveOn && canArch && !template;
  /** The laptop's "⋯ Page" menu: the things you do now and then, so the header keeps only what you reach for often. */
  const pageMenu = (anchor: HTMLElement) =>
    openMenu(anchor, [
      ...(showTemplate ? [{ label: 'Save as template…', icon: 'template' as const, action: () => void saveTemplate() }] : []),
      ...(canSpace ? [{ label: '3D view', icon: 'graph' as const, action: () => openNav('space') }] : []),
      ...(canSize ? [{ separator: true as const }, ...sizeItems()] : []),
      ...(showWs ? [{ separator: true as const }, ...wsItems()] : []),
      ...(showArchive ? [{ separator: true as const }, { label: archived ? 'Restore from the Archive' : 'Archive page', icon: 'archive' as const, action: archiveNow }] : []),
    ].filter((item, i, all) => !('separator' in item) || (i > 0 && i < all.length - 1)));
  const pageMenuHasItems = showTemplate || canSpace || canSize || showWs || showArchive;

  return (
    <header className={'ed-head' + (compact ? ' compact' : '') + (more ? ' more' : '')}>
      {!compact && (
      <button
        className="btn ed-back"
        onClick={() => {
          if (template) setFilter({ kind: 'templates' });
          else if (attendance) setFilter({ kind: 'journal' });
          navigate({ name: 'library' });
        }}
      >
        <Icon name="back" />
        <span className="ed-back-lbl">{template ? 'Templates' : attendance ? 'Journal' : 'Library'}</span>
      </button>
      )}
      {!compact && <BackForward />}
      {!compact && !template && <IconButton pageId={pageId} />}
      {!compact && (
      <input
        ref={titleRef}
        className="ed-title"
        value={title}
        placeholder={template ? 'Untitled template' : 'Untitled'}
        aria-label={template ? 'Template name' : 'Page title'}
        maxLength={120}
        onChange={(e) =>
          mutatePage(pageId, (p) => {
            p.title = e.target.value;
          }, { history: 'none' })
        }
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      )}
      {!compact && !template && <StarButton pageId={pageId} />}
      <div className="ed-actions">
        <button className="icon-btn" aria-label="Undo" title={`Undo (${MOD_LABEL}+Z)`} disabled={!canUndo} onClick={() => undo(pageId)}>
          <Icon name="undo" />
        </button>
        <button className="icon-btn" aria-label="Redo" title={`Redo (${MOD_LABEL}+Shift+Z)`} disabled={!canRedo} onClick={() => redo(pageId)}>
          <Icon name="redo" />
        </button>
      </div>
      {!compact && (
        <button className="icon-btn ed-more" aria-expanded={more} aria-label={more ? 'Fewer page options' : 'More page options'} title="Group, tags, outline, history, export…" onClick={() => setMore(!more)}>
          <Icon name="more" size={22} />
        </button>
      )}
      {!template && !compact && (
        <>
      {groupsOn && (
      <select
        className="field ed-group"
        aria-label="Group"
        value={groupId && groups.some((g) => g.id === groupId) ? groupId : ''}
        onChange={async (e) => {
          if (e.target.value === '__new') {
            const v = await ask({ title: 'New group', okLabel: 'Create group', placeholder: 'Group name' });
            if (v?.trim()) setPageGroup(pageId, createGroup(v).id);
            return;
          }
          setPageGroup(pageId, e.target.value || null);
        }}
      >
        <option value="">No group</option>
        {groupTree(groups).map(({ group: g, depth }) => (
          <option key={g.id} value={g.id}>
            {'\u00a0\u00a0\u00a0'.repeat(depth) + g.name}
          </option>
        ))}
        <option value="__new">New group…</option>
      </select>
      )}
      {tagsOn && <TagEditor pageId={pageId} />}
      {linksOn && <Backlinks pageId={pageId} />}
      {phone && templatesOn && (
      <button
        className="btn ed-template"
        aria-label="Save as template"
        title="Keep this page's layout and boxes as a template for new pages"
        onClick={async () => {
          const name = await ask({ title: 'Save as template', initial: title, okLabel: 'Save template', placeholder: 'Template name', text: 'New pages made from it are independent copies.' });
          if (name !== null && saveAsTemplate(pageId, name)) toast(`Saved template “${name.trim() || title || 'Untitled template'}”`);
        }}
      >
        <Icon name="template" size={16} />
        <span className="ed-lbl">Save as template</span>
      </button>
      )}
        </>
      )}
      <span className="ed-sep" aria-hidden="true" />
      {app !== 'sheet' && (
      <button className="btn ed-outline" aria-label="Outline" title="Headings, frames and links of this page" onClick={() => openNav('outline')}>
        <Icon name="outline" size={16} />
        <span className="ed-lbl">Outline</span>
      </button>
      )}
      {phone && app !== 'doc' && app !== 'sheet' && app !== 'script' && spaceOn && (
      <button className="btn ed-space" aria-label="3D view" title="See this page's boxes in 3D: place them nearer or further away" onClick={() => openNav('space')}>
        <Icon name="graph" size={16} />
        <span className="ed-lbl">3D</span>
      </button>
      )}
      {phone && app !== 'doc' && app !== 'sheet' && app !== 'script' && (
      <button
        className="btn ed-size"
        aria-label="Page size and layout"
        title={sheet ? "Page size and layout: this page has edges. Change its size, make it infinite, tidy it." : "Page size and layout: this page has no edges. Give it a size, or tidy it."}
        onClick={(e) => {
          const landscape = !!sheet && sheet.w > sheet.h;
          openMenu(e.currentTarget, [
            { heading: 'Page size' },
            { label: 'Portrait page', check: !!sheet && !landscape, action: () => setPageSize(pageId, 'portrait') },
            { label: 'Landscape page', check: landscape, action: () => setPageSize(pageId, 'landscape') },
            { label: 'Infinite page', check: !sheet, action: () => setPageSize(pageId, 'infinite') },
            ...(sheet
              ? [
                  { separator: true as const },
                  { label: 'Add room below', action: () => growPage(pageId, 'down') },
                  { label: 'Add room to the right', action: () => growPage(pageId, 'right') },
                ]
              : []),
            { separator: true as const },
            { label: 'Tidy layout…', action: () => openTidy(pageId) },
            ...(liveDrawing(useNotes.getState().pages[pageId]?.drawing)
              ? [
                  { separator: true as const },
                  { heading: 'Drawing' },
                  { label: 'In front of the boxes', check: !useNotes.getState().pages[pageId]?.drawing?.behind, action: () => setDrawingBehind(pageId, false) },
                  { label: 'Behind all the boxes', check: !!useNotes.getState().pages[pageId]?.drawing?.behind, action: () => setDrawingBehind(pageId, true) },
                ]
              : []),
          ]);
        }}
      >
        <Icon name="pages" size={16} />
        <span className="ed-lbl">{COARSE ? 'Page size' : 'Page'}</span>
      </button>
      )}
      <button className="btn ed-history" aria-label="History" title="Earlier versions of this page" onClick={() => setShowHistory(true)}>
        <Icon name="history" size={16} />
        <span className="ed-lbl">History</span>
      </button>
      {showHistory && <HistoryPanel pageId={pageId} onClose={() => setShowHistory(false)} />}
      {Object.entries(addons).filter(([, m]) => m.Panel).map(([id, m]) => (
        <button key={id} className={'btn ed-addon' + (openAddon === id ? ' on' : '')} aria-pressed={openAddon === id} onClick={() => openAddonPanel(openAddon === id ? null : (id as AddOnId))}>
          <Icon name={m.panelIcon ?? 'puzzle'} size={16} />
          {m.panelLabel ?? id}
        </button>
      ))}
      {!compact && (
        <>
          {canvasOn && app !== 'sheet' && (
            <button className="btn ed-phoneonly" onClick={() => toggleFocusMode()}>
              <Icon name="focus" size={16} />
              Focus mode
            </button>
          )}
          <button className="btn ed-phoneonly" onClick={() => openNav('switcher')}>
            <Icon name="search" size={16} />
            Search
          </button>
          <button className="btn ed-phoneonly" onClick={() => openNav('commands')}>
            <Icon name="command" size={16} />
            All actions
          </button>
        </>
      )}
      {phone && wsOn && wsCount > 1 && canArch && !template && (
        <button
          className="btn ed-archive ed-ws"
          aria-label="Move or copy this page to another workspace"
          title="Move or copy this page to another workspace"
          onClick={(e) => openMenu(e.currentTarget, workspaceMoveItems([pageId], () => navigate({ name: 'library' })).slice(0, -1))}
        >
          <Icon name="workspace" size={16} />
          <span className="ed-lbl">Workspace</span>
        </button>
      )}
      {phone && archiveOn && canArch && !template && (
        <button
          className="btn ed-archive"
          aria-label={archived ? 'Restore this page from the Archive' : 'Archive this page'}
          title={archived ? 'Bring this page back into the library' : 'Put this page in the Archive: kept, but out of the library and search'}
          onClick={() => {
            if (archived) restorePage(pageId);
            else if (archivePage(pageId)) navigate({ name: 'library' });
          }}
        >
          <Icon name="archive" size={16} />
          <span className="ed-lbl">{archived ? 'Restore' : 'Archive'}</span>
        </button>
      )}
      {!template && (
      <button
        className="btn ed-export"
        aria-label="Export"
        title="Export this page"
        onClick={(e) => openMenu(e.currentTarget, [{ heading: 'Export this page as' }, ...EXPORT_ITEMS(pageId)])}
      >
        <Icon name="export" size={16} />
        <span className="ed-lbl">Export</span>
      </button>
      )}
      {!phone && pageMenuHasItems && (
        <button className="icon-btn ed-pagemenu" aria-haspopup="menu" aria-label="More for this page: template, 3D, size, workspace, archive" title="More for this page" onClick={(e) => pageMenu(e.currentTarget)}>
          <Icon name="more" size={20} />
        </button>
      )}
      <SaveStatus />
    </header>
  );
}

/** The page's icon beside its title: click to choose or change it (an emoji). */
function IconButton({ pageId }: { pageId: string }) {
  const icon = useNotes((s) => s.pages[pageId]?.icon ?? null);
  return (
    <button className={'icon-btn ed-icon' + (icon ? ' has' : '')} aria-label={icon ? `Page icon ${icon}: change` : 'Add a page icon'} title={icon ? 'Change the page icon' : 'Add a page icon'} onClick={() => void choosePageIcon(pageId, icon)}>
      {icon ? <span aria-hidden="true">{icon}</span> : <Icon name="sticky" size={18} />}
      <span className="ed-lbl-more">{icon ? 'Page icon' : 'Add a page icon'}</span>
    </button>
  );
}

/** Star or un-star this page: starred pages are listed under Favorites in the library's sidebar. */
function StarButton({ pageId }: { pageId: string }) {
  const starred = useFavorites((s) => s.ids.includes(pageId));
  return (
    <button className={'icon-btn ed-star' + (starred ? ' on' : '')} aria-pressed={starred} aria-label={starred ? 'Remove from favorites' : 'Add to favorites'} title={starred ? 'Remove from favorites' : 'Add to favorites (shown in the sidebar)'} onClick={() => toggleStar(pageId)}>
      <Icon name="star" size={18} />
    </button>
  );
}

function SaveStatus() {
  const save = useNotes((s) => s.save);
  const kind = useNotes((s) => s.storageKind);
  const text =
    save.state === 'saving' ? 'Saving…' : save.state === 'saved' ? (kind === 'desktop' ? 'Saved' : 'Saved in browser') : save.state === 'error' ? save.message : '';
  return (
    <span className={'status' + (save.state === 'error' ? ' error' : '')} aria-live="polite" title={save.message}>
      {text}
    </span>
  );
}

function TagEditor({ pageId }: { pageId: string }) {
  const tags = useNotes((s) => s.pages[pageId]?.tags ?? []);
  const pages = useDeferredValue(useNotes((s) => s.pages));
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const known = useMemo(() => {
    const all = new Set<string>();
    for (const p of libraryPages(pages)) p.tags.forEach((t) => all.add(t));
    return [...all].sort();
  }, [pages]);

  const setTags = (next: string[]) =>
    mutatePage(pageId, (p) => {
      p.tags = next;
    }, { history: 'none' });

  const add = () => {
    const t = normTag(draft);
    setDraft('');
    if (t && !tags.includes(t)) setTags([...tags, t]);
  };

  return (
    <div className="tags-ed" onClick={() => inputRef.current?.focus()}>
      {tags.map((t) => (
        <span key={t} className="chip">
          #{t}
          <button className="chip-x" aria-label={`Remove tag ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        className="tag-input"
        list="known-tags"
        placeholder={tags.length ? 'Add tag' : 'Add tags'}
        aria-label="Add a tag"
        value={draft}
        onChange={(e) => {
          const v = e.target.value;
          // Picking a suggestion from the datalist arrives as a full value.
          if (known.includes(v) && !(e.nativeEvent as InputEvent).inputType) {
            setDraft('');
            if (!tags.includes(v)) setTags([...tags, v]);
          } else setDraft(v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          } else if (e.key === 'Backspace' && !draft && tags.length) {
            setTags(tags.slice(0, -1));
          }
        }}
        onBlur={add}
      />
      <datalist id="known-tags">
        {known.filter((t) => !tags.includes(t)).map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
    </div>
  );
}

/* ---------------- Toolbars ---------------- */

const TOOLS: { type: AddKind; label: string; feature?: FeatureId }[] = [
  { type: 'text', label: 'Note' },
  { type: 'image', feature: 'media', label: 'Image' },
  { type: 'audio', feature: 'media', label: 'Audio' },
  { type: 'pdf', feature: 'media', label: 'PDF' },
  { type: 'card', feature: 'cards', label: 'Card' },
  { type: 'checklist', label: 'List' },
  { type: 'table', label: 'Table' },
  { type: 'frame', label: 'Frame' },
];

function AddToolbar({ pageId }: { pageId: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const recorder = useRef<Recording | null>(null);
  const [recSeconds, setRecSeconds] = useState<number | null>(null); // null = not recording
  const place = (files: File[], size: [number, number] = [360, 260]) => {
    const spot = canvasApi.current?.visibleSpot(...size) ?? { x: 120, y: 120 };
    void addMediaFiles(pageId, files, spot).then((ids) => ids.length && setSelected(ids));
  };

  // Elapsed time while recording; leaving the page throws an unfinished recording away.
  useEffect(() => {
    if (recSeconds === null) return;
    const t = setInterval(() => setRecSeconds((s) => (s === null ? s : s + 1)), 1000);
    return () => clearInterval(t);
  }, [recSeconds === null]);
  useEffect(() => () => recorder.current?.cancel(), []);

  const toggleRecord = async () => {
    if (recorder.current) {
      const rec = recorder.current;
      recorder.current = null;
      setRecSeconds(null);
      try {
        const blob = await rec.stop();
        const spot = canvasApi.current?.visibleSpot(320, 88) ?? { x: 120, y: 120 };
        const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const id = await addAudio(pageId, blob, spot, `Recording ${stamp}`);
        if (id) setSelected([id]);
      } catch (e) {
        toast(e instanceof Error ? e.message : 'The recording failed.');
      }
      return;
    }
    try {
      recorder.current = await startRecording();
      setRecSeconds(0);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Recording isn’t available here.');
    }
  };

  /** Card: a new card (opened at once to give it a picture and a label) or one that already exists in the Cards gallery. */
  const addCard = (anchor: HTMLElement) => {
    const api = canvasApi.current;
    if (!api) return;
    const place = (cardId: string) => {
      const id = addCardBox(pageId, cardId, api.visibleSpot(220, 220));
      if (id) setSelected([id]);
    };
    const existing = cardsOf(useNotes.getState().pages).sort((a, b) => b.updated - a.updated);
    const items: MenuItem[] = [{ label: 'New card', action: () => { const c = createCard(); place(c.id); openCard(c.id); } }];
    if (existing.length) {
      items.push({ separator: true }, { heading: existing.length > 12 ? 'Add an existing card (12 most recent)' : 'Add an existing card' });
      for (const c of existing.slice(0, 12)) items.push({ label: cardLabel(c), action: () => place(c.id) });
    }
    openMenu(anchor, items);
  };

  const add = (type: AddKind, anchor?: HTMLElement) => {
    const api = canvasApi.current;
    if (!api) return;
    if (type === 'card') {
      if (anchor) addCard(anchor);
      return;
    }
    if (type === 'image') {
      fileRef.current?.click();
      return;
    }
    if (type === 'audio') {
      audioRef.current?.click();
      return;
    }
    if (type === 'pdf') {
      pdfRef.current?.click();
      return;
    }
    const spot = type === 'frame' ? api.visibleSpot(360, 240) : type === 'sticky' ? api.visibleSpot(STICKY_SIZE, STICKY_SIZE) : api.visibleSpot(type === 'code' ? 432 : 300, 80);
    let id = '';
    flushSync(() => {
      id = addBlock(pageId, type, spot);
      if (type === 'text') freshText.add(id);
      setSelected([id]);
    });
    if (type !== 'frame') api.focusBlock(id);
  };
  const selectMode = useCanvas((s) => s.selectMode);
  const drawing = useDraw((s) => s.open);
  const disabledFeatures = useFeatures((s) => s.disabled);
  return (
    <div className="tools" role="toolbar" aria-label="Add to page">
      <button
        className={'tool touch-only' + (selectMode ? ' on' : '')}
        aria-pressed={selectMode}
        title="Select several boxes"
        onClick={() => setSelectMode(!selectMode)}
      >
        <Icon name="select" />
        Select
      </button>
      {TOOLS.filter((t) => !t.feature || isFeatureOn(disabledFeatures, t.feature)).map((t) => (
        <button key={t.type} className="tool" title={t.type === 'text' ? 'Add a note: its bar switches it between Text, Sticky and Code (S adds a sticky, C a code note)' : `Add ${t.label.toLowerCase()}`} onClick={(e) => add(t.type, e.currentTarget)}>
          <Icon name={t.type} />
          {t.label}
        </button>
      ))}
      {canRecord() && isFeatureOn(disabledFeatures, 'media') && (
        <button
          className={'tool' + (recSeconds !== null ? ' on' : '')}
          aria-pressed={recSeconds !== null}
          title={recSeconds !== null ? 'Stop recording and add it to the page' : 'Record audio from the microphone'}
          onClick={() => void toggleRecord()}
        >
          <Icon name="mic" />
          {recSeconds !== null ? `Stop ${formatDuration(recSeconds)}` : 'Record'}
        </button>
      )}
      {isFeatureOn(disabledFeatures, 'drawing') && (
        <button
          className={'tool' + (drawing ? ' on' : '')}
          aria-pressed={drawing}
          title="Draw on the page, among the boxes"
          onClick={toggleDraw}
        >
          <Icon name="draw" />
          Draw
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*,video/mp4,video/webm,video/quicktime,video/ogg"
        multiple
        className="sr"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          const spot = canvasApi.current?.visibleSpot(360, 260) ?? { x: 120, y: 120 };
          void addImages(pageId, files, spot).then((ids) => ids.length && setSelected(ids));
        }}
      />
      <input
        ref={audioRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac,.weba"
        multiple
        className="sr"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          place(files, [320, 88]);
        }}
      />
      <input
        ref={pdfRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="sr"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          place(files, [360, 480]);
        }}
      />
    </div>
  );
}

function ZoomControls() {
  const zoom = useCanvas((s) => s.zoom);
  return (
    <div className="zoom">
      <button className="icon-btn" aria-label="Zoom out" onClick={() => canvasApi.current?.zoomTo(zoom / 1.2)}>
        <Icon name="minus" size={16} />
      </button>
      <button
        className="val"
        title="Zoom options"
        aria-haspopup="menu"
        onClick={(e) =>
          openMenu(e.currentTarget, [
            { heading: 'Zoom' },
            { label: `Zoom to fit  (${MOD_LABEL}+1)`, action: () => canvasApi.current?.fit() },
            { label: 'Zoom to selection  (Shift+2)', action: () => canvasApi.current?.fitSelection() },
            { separator: true },
            { label: '50%', check: Math.abs(zoom - 0.5) < 0.005, action: () => canvasApi.current?.zoomTo(0.5) },
            { label: `100%  (${MOD_LABEL}+0)`, check: Math.abs(zoom - 1) < 0.005, action: () => canvasApi.current?.zoomTo(1) },
            { label: '200%', check: Math.abs(zoom - 2) < 0.005, action: () => canvasApi.current?.zoomTo(2) },
            { separator: true },
            { label: `Hand tool  (${usePrefs.getState().keymap.hand})`, check: useCanvas.getState().hand, action: () => setHand(!useCanvas.getState().hand) },
            { label: `Show the map  (${usePrefs.getState().keymap.minimap})`, check: usePrefs.getState().minimap, action: () => setMinimap(!usePrefs.getState().minimap, getStorage()) },
          ])
        }
      >
        {Math.round(zoom * 100)}%
      </button>
      <button className="icon-btn" aria-label="Zoom in" onClick={() => canvasApi.current?.zoomTo(zoom * 1.2)}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

/** `insert`: show the "＋ Insert" button on a touch screen (only where the "/" menu is mounted: free canvas pages, not documents). */
export function FormatBar({ pageId, insert = false }: { pageId: string; insert?: boolean }) {
  const editor = useCanvas((s) => s.activeEditor);
  if (!editor || editor.isDestroyed) return null;
  return <FormatButtons editor={editor} pageId={pageId} insert={insert} />;
}

function FormatButtons({ editor, pageId, insert: canInsert }: { editor: TipTapEditor; pageId: string; insert: boolean }) {
  const canvasOn = useFeature('canvas');
  const addons = useAddons((s) => s.loaded);
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      code: e.isActive('code'),
      link: e.isActive('link'),
    }),
  });
  const chain = () => editor.chain().focus();
  const b = (label: string, content: React.ReactNode, active: boolean, run: () => void, style?: React.CSSProperties) => (
    <button
      key={label}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={active ? 'on' : ''}
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      {content}
    </button>
  );
  /** The "/" menu without a keyboard: in an empty box the choice takes its place, in one with words it turns the box into another kind. */
  const insertMenu = () => {
    const el = editor.view.dom as HTMLElement;
    const id = el.closest<HTMLElement>('[data-id]')?.dataset.id;
    const blk = useNotes.getState().pages[pageId]?.blocks.find((x) => x.id === id);
    if (!id || !blk || blk.type !== 'note' || blk.style === 'code') return;
    const empty = !editor.getText().trim();
    if (!empty && blk.locked) return;
    const r = el.getBoundingClientRect();
    openSlash({ pageId, screen: { x: r.left, y: r.bottom + 6 }, world: { x: blk.x, y: blk.y }, focus: (i) => canvasApi.current?.focusBlock(i), ...(empty ? { replace: id } : { turn: id }) });
  };
  const editLink = async () => {
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = await ask({ title: prev ? 'Edit link' : 'Add link', initial: prev ?? 'https://', okLabel: 'Apply', text: 'Leave empty to remove the link.' });
    if (url === null) return;
    if (!url.trim()) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };
  // A sticky's editor only has some of these; buttons for missing ones are left out.
  const has = (name: string) => !!(editor.schema.marks[name] || editor.schema.nodes[name]);
  const sections = [
    // On a touch screen, the way out of typing: the keyboard closes and the box's own buttons (colour, delete…) come back.
    COARSE ? [b('Done typing: show this box’s buttons', <Icon name="done" size={19} />, false, () => { editor.commands.blur(); }, { fontWeight: 650 })] : [],
    [
      has('bold') && b('Bold', 'B', st.bold, () => chain().toggleBold().run()),
      has('italic') && b('Italic', 'I', st.italic, () => chain().toggleItalic().run(), { fontStyle: 'italic' }),
      has('underline') && b('Underline', 'U', st.underline, () => chain().toggleUnderline().run(), { textDecoration: 'underline' }),
      has('strike') && b('Strikethrough', 'S', st.strike, () => chain().toggleStrike().run(), { textDecoration: 'line-through' }),
      has('code') && b('Inline code', '</>', st.code, () => chain().toggleCode().run()),
    ],
    [
      has('heading') && b('Heading', 'H1', st.h1, () => chain().toggleHeading({ level: 1 }).run()),
      has('heading') && b('Subheading', 'H2', st.h2, () => chain().toggleHeading({ level: 2 }).run()),
      has('blockquote') && b('Quote', COARSE ? <Icon name="quote" size={18} /> : '❝', st.quote, () => chain().toggleBlockquote().run()),
    ],
    [
      has('bulletList') && b('Bulleted list', COARSE ? <Icon name="bullets" size={18} /> : '• List', st.bullet, () => chain().toggleBulletList().run()),
      has('orderedList') && b('Numbered list', COARSE ? <Icon name="numbers" size={18} /> : '1. List', st.ordered, () => chain().toggleOrderedList().run()),
    ],
    [
      has('link') && b('Link', <Icon name="link" size={16} />, st.link, () => void editLink()),
      b('Clear formatting', COARSE ? <Icon name="eraser" size={18} /> : 'Clear', false, () => chain().unsetAllMarks().clearNodes().run(), { fontWeight: 500 }),
    ],
    // No "/" key on a touch screen: a button opens the same menu.
    COARSE && canInsert && canvasOn ? [b('Insert or turn into…', <Icon name="insert" size={19} />, false, insertMenu, { fontWeight: 600 })] : [],
  ].map((items) => items.filter(Boolean)).filter((items) => items.length);
  return (
    <div className="fmt" role="toolbar" aria-label="Text formatting">
      {sections.map((items, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="sep" />}
          {items}
        </Fragment>
      ))}
      {Object.entries(addons).map(([id, m]) => m.FormatTool && (
        <Fragment key={id}>
          <span className="sep" />
          <m.FormatTool editor={editor} />
        </Fragment>
      ))}
    </div>
  );
}
