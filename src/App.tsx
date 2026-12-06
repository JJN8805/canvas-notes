import { useEffect, useState } from 'react';
import { isModuleLoadFailure, nextHeal, parseHealState } from './lib/bootHeal';
import { useRoute } from './lib/route';
import { initNotes, useNotes } from './store/notes';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { navigate } from './lib/route';
import { Library } from './components/library/Library';
import { Editor } from './components/editor/Editor';
import { Navigation } from './components/nav/Navigation';
import { Overlays } from './components/ui/Overlays';
import { TemplatePicker } from './components/library/TemplatePicker';
import { SettingsDialog } from './components/ui/SettingsDialog';
import { LinkDialog } from './components/nav/LinkDialog';
import { TodayAllDialog } from './components/nav/TodayAllDialog';
import { FindAllDialog } from './components/nav/FindAllDialog';
import { CardViewHost } from './components/cards/CardViewHost';
import { AddonOverlays } from './addons/AddonOverlays';
import { SyncPanel } from './components/sync/SyncPanel';
import { openJournal } from './store/journal';
import { featureOn, useFeature } from './store/features';
import { dateKey, isTodayShortcut } from './lib/daily';
import { useDraw } from './store/draw';
import { useUi } from './store/ui';
import { initSync } from './sync/controller';
import { setupDesktopWidgets } from './widgets';
import { startAutoArchive } from './store/autoArchive';
import { startHomeWidgets } from './store/homeWidgets';
import { startDesktopReminders } from './store/desktopReminders';
import { closeDuePeriods, closeDuePeriodsElsewhere } from './store/repeat';
import { switchWorkspace } from './store/workspaces';
import { isCaptureShortcut, listWorkspaces, workspaceShortcut } from './lib/workspaces';
import { quickCaptureFlow } from './components/library/workspaceMenu';
import { colorVar } from './lib/util';
import { startPerfLog } from './lib/perf';

export function App() {
  const status = useNotes((s) => s.status);
  const error = useNotes((s) => s.error);
  const route = useRoute();

  useEffect(() => {
    void initNotes();
  }, []);

  // A script that would not load (the dev server restarted, or was still bundling): reload by itself a few times before showing an error.
  const [healing, setHealing] = useState(false);
  useEffect(() => {
    if (status !== 'failed' || !isModuleLoadFailure(error)) return;
    let key = 'ui.bootHeal';
    let next: ReturnType<typeof nextHeal>;
    try {
      next = nextHeal(parseHealState(sessionStorage.getItem(key)), Date.now());
      if (next.reload) sessionStorage.setItem(key, JSON.stringify(next.state));
    } catch {
      return; // no storage: leave the message and the button
    }
    if (!next.reload) return;
    setHealing(true);
    const t = window.setTimeout(() => location.reload(), next.delayMs);
    return () => window.clearTimeout(t);
  }, [status, error]);

  // Ctrl+Alt+D opens the Journal at today from anywhere (today's page is made from the daily template if it doesn't exist yet).
  useEffect(() => {
    if (status !== 'ready') return;
    const onKey = (e: KeyboardEvent) => {
      if (!isTodayShortcut(e) || !featureOn('journal')) return;
      if (useUi.getState().dialog || useDraw.getState().open) return;
      e.preventDefault();
      openJournal(dateKey());
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [status]);

  // Android home screen widgets: apply what was done on them, and keep what they show up to date.
  useEffect(() => {
    if (status === 'ready') {
      void startHomeWidgets();
      void startDesktopReminders(); // does nothing except in the desktop app
    }
  }, [status]);

  // Lists that clear themselves every period: close any period that ended (at start, every half minute, and on coming back).
  useEffect(() => {
    if (status !== 'ready') return;
    const run = () => void closeDuePeriods();
    run();
    const t = window.setInterval(run, 30_000);
    document.addEventListener('visibilitychange', run);
    // The workspaces that are not open are read from storage, so that is done less often: shortly after start, every 15 minutes and on
    // coming back after a while.
    let last = 0;
    const elsewhere = () => {
      if (Date.now() - last < 5 * 60_000) return;
      last = Date.now();
      void closeDuePeriodsElsewhere().catch((e) => console.warn('Repeating lists in other workspaces', e));
    };
    const first = window.setTimeout(elsewhere, 20_000);
    const slow = window.setInterval(elsewhere, 15 * 60_000);
    const back = () => !document.hidden && elsewhere();
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(first);
      window.clearInterval(slow);
      document.removeEventListener('visibilitychange', run);
      document.removeEventListener('visibilitychange', back);
    };
  }, [status]);

  const syncOn = useFeature('sync');
  useEffect(() => {
    if (status === 'ready' && syncOn) void initSync().catch((e) => console.error('Sync setup failed', e));
  }, [status, syncOn]);

  // Workspaces: the open one was deleted on another device, or the address names a page that lives in another workspace.
  const openWorkspace = useNotes((s) => s.workspace);
  const workspaceRows = useNotes((s) => s.workspaces);
  const elsewhere = useNotes((s) => s.elsewhere);
  const pageHere = useNotes((s) => (route.name === 'page' ? !!s.pages[route.id] : true));
  useEffect(() => {
    if (status !== 'ready') return;
    if (openWorkspace && !workspaceRows.some((w) => w.id === openWorkspace)) void switchWorkspace('');
    else if (route.name === 'page' && !pageHere) {
      const stub = elsewhere.find((e) => e.id === route.id);
      if (stub) void switchWorkspace(stub.workspace, { go: false });
    }
  }, [status, openWorkspace, workspaceRows, route, pageHere, elsewhere]);

  // Ctrl+Alt+1 … 9 open the workspaces in order (1 is Main).
  useEffect(() => {
    if (status !== 'ready') return;
    const onKey = (e: KeyboardEvent) => {
      if (isCaptureShortcut(e) && featureOn('workspaces')) {
        if (useUi.getState().dialog || useDraw.getState().open) return;
        e.preventDefault();
        void quickCaptureFlow();
        return;
      }
      const n = workspaceShortcut(e);
      if (n === null || !featureOn('workspaces')) return;
      if (useUi.getState().dialog || useDraw.getState().open) return;
      const st = useNotes.getState();
      const target = listWorkspaces(st.workspaces, st.mainName)[n - 1];
      if (!target) return;
      e.preventDefault();
      void switchWorkspace(target.id);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [status]);

  // The open workspace's colour tints the sidebar's top edge (Main has none), so you can tell the desks apart at a glance.
  const accentRows = useNotes((s) => s.workspaces);
  useEffect(() => {
    const color = accentRows.find((w) => w.id === openWorkspace)?.color;
    document.documentElement.style.setProperty('--ws-accent', color ? colorVar(color) : 'transparent');
  }, [accentRows, openWorkspace]);
  useEffect(() => startPerfLog(), []);

  // The automatic archive file (laptop app only, and only when switched on in Settings → Data).
  useEffect(() => {
    if (status === 'ready') startAutoArchive();
  }, [status]);

  // Bring back the desktop widgets (laptop app only).
  useEffect(() => {
    if (status === 'ready') void setupDesktopWidgets();
  }, [status]);

  if (status === 'loading') return <div className="loading">Opening your notes…</div>;
  if (status === 'failed' && healing) return <div className="loading">Reconnecting…</div>;
  if (status === 'failed') {
    return (
      <div className="loading">
        <div className="load-error">
          <h1>Your notes couldn’t be opened</h1>
          <p>{error}</p>
          <button className="btn primary" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* A failure in one page or screen leaves a message, not a blank window: the way back to the library stays. */}
      <ErrorBoundary
        resetKey={route.name === 'page' ? route.id : route.name}
        fallback={(error, reset) => (
          <div className="loading">
            <div className="load-error">
              <h1>This screen couldn’t be shown</h1>
              <p>Your notes are saved as you work and weren’t touched. {error.message ? `(${error.message.slice(0, 160)})` : ''}</p>
              <div className="row">
                <button className="btn" onClick={reset}>Try again</button>
                <button className="btn primary" onClick={() => { navigate({ name: 'library' }); reset(); }}>Back to the library</button>
              </div>
            </div>
          </div>
        )}
      >
        {route.name === 'page' ? <Editor key={route.id} pageId={route.id} /> : <Library />}
      </ErrorBoundary>
      <SyncPanel />
      <TemplatePicker />
      <SettingsDialog />
      <CardViewHost />
      <LinkDialog />
      <TodayAllDialog />
      <FindAllDialog />
      <AddonOverlays />
      <Navigation />
      <Overlays />
    </>
  );
}
