import type { Page } from '../types';
import { adopt, splitGroups, workspaceOf } from '../lib/workspaces';
import { captureBox, cleanCapture, INBOX_TITLE, type CaptureOptions } from '../lib/capture';
import { isSafeId } from '../storage/validate';
import { sheetForContent } from '../lib/sheet';
import { newId } from '../lib/util';
import { flushAll, getStorage, refreshFromDisk, get } from './notes';
import { toast } from './ui';
import { workspaceName } from './workspaces';

/**
 * Adds a note to the "Inbox" page of a workspace (made on the first capture), whichever workspace is open. It works from the stored copy,
 * so the open workspace's unsaved edits are saved first. Returns the Inbox page's id, or null when there was nothing to add.
 */
export async function captureTo(workspace: string, text: string, options: CaptureOptions = {}): Promise<string | null> {
  const clean = cleanCapture(text);
  if (!clean) return null;
  await flushAll();
  const storage = getStorage();
  const loaded = await storage.loadAll();
  const rows = splitGroups(loaded.groups, null).workspaces;
  const all = adopt(loaded.pages, rows);
  // A page the person chose on the widget wins (it may be in another workspace); if it is gone, the note still goes to the Inbox.
  const chosen = options.page && isSafeId(options.page) ? all.find((p) => p.id === options.page && p.kind !== 'template' && !p.archived) ?? null : null;
  const inbox = chosen ?? all.find((p) => p.kind !== 'template' && !p.archived && !p.dailyDate && workspaceOf(p) === workspace && p.title.trim() === INBOX_TITLE) ?? null;
  const target = inbox ? workspaceOf(inbox) : workspace;
  let id: string;
  if (inbox) {
    id = inbox.id;
    await storage.savePage({ ...inbox, blocks: [...inbox.blocks, captureBox(inbox.blocks, clean, options)], updated: Date.now() });
  } else {
    const now = Date.now();
    const blocks = [captureBox([], clean, options)];
    const page: Page = { id: (id = newId()), title: INBOX_TITLE, groupId: null, tags: [], blocks, arrows: [], created: now, updated: now, rev: 0, sheet: sheetForContent(blocks), ...(workspace ? { workspace } : {}) };
    await storage.savePage(page);
  }
  await refreshFromDisk();
  // The workspace is only worth naming when there is more than one.
  const many = get().workspaces.length > 0;
  const where = inbox && inbox.title.trim() !== INBOX_TITLE ? `“${inbox.title.trim() || 'Untitled'}”` : `${INBOX_TITLE}${many ? ` in ${workspaceName(target)}` : ''}`;
  toast(`Added to ${where}`, target === (get().workspace ?? '') ? { label: 'Open', run: () => void import('./workspaces').then((m) => m.openPageAnywhere(id)) } : undefined);
  return id;
}
