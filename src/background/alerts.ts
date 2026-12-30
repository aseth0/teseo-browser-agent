// Alerts for what waits for the user while the chat is not in view (core/interaction-kinds, Settings →
// Alerts): each raised under an id (a question's, a session's step limit, the recording) and cleared
// once nothing waits on it any more. At `badge` the toolbar icon shows "!" (background/badge) while one
// waits; at `notify` also a system notification, whose click shows the chat's tab, and its side panel
// when the browser lets it (as a watch's does, background/watches). Never a sound (silent: true).
// What the chats in view are is told by each chat on its port (background/session `view`).
// Whatever its level and wherever its chat is, each is listed as waiting for the toolbar popup until it
// is cleared (WAITING_LIST): an action its asker lets the popup answer, Allow this once or Deny; every
// one shown from there as a click on its notification shows it. Only the extension's pages list them.
import { browser } from 'wxt/browser';
import { alertOf, INTERACTION_DEFS, type AlertLevel, type InteractionKind } from '../core/interaction-kinds';
import { bestEffort } from '../core/errors';
import { WAITING_ANSWER, WAITING_CHANGED, WAITING_LIST, WAITING_OPEN, type WaitingItem } from '../core/protocol';
import { onRuntime, sendRuntime } from '../core/runtime';
import { isExtensionPage } from '../core/sender';
import { alertLevel } from '../storage/settings-select';
import { setBadgePart } from './badge';
import { settingsNow } from './settings';
import { showChat } from './open-chat';
import { panelShownIn } from './panel-windows';
import { showScheduledTask } from './scheduled-show';

const PREFIX = 'ba-alert:';

// Where the chat that waits is: its tab (floating, full screen, the Agents Panel), else its window's side panel.
export interface AlertWhere {
  tabId?: number;
  windowId?: number;
  sidePanel?: boolean;
  scheduledTask?: string; // a scheduled task's run with no chat: the Agents Panel, at that task
}

interface Raised {
  where: AlertWhere;
  badge: boolean;
  notified: boolean;
}

// What waits, for the popup: `answer`, given by its asker where Allow or Deny answers it (an action).
interface Waiting {
  item: WaitingItem;
  where: AlertWhere;
  answer?: (allow: boolean) => void;
}

const raised = new Map<string, Raised | null>(); // null: its level is being read
const waiting = new Map<string, Waiting>();
// The popup asks again: nothing in it, only that it changed.
const waitingChanged = () => {
  try {
    void bestEffort(sendRuntime({ type: WAITING_CHANGED }), 'waiting');
  } catch {
    // no page to tell (a worker under test)
  }
};
const views = new Map<object, { shown: boolean; windowId?: number }>(); // the chats that said whether they show

const levelNow = (kind: InteractionKind): Promise<AlertLevel> =>
  settingsNow().then((s) => alertLevel(s, kind), () => INTERACTION_DEFS[kind].level);

const updateBadge = () => setBadgePart('waiting', [...raised.values()].some((r) => !!r?.badge));

// A chat says whether it shows (none: it is gone).
export function noteChatView(chat: object, view: { shown: boolean; windowId?: number } | undefined): void {
  if (view) views.set(chat, view);
  else views.delete(chat);
}
// Whether a chat shows in that window (one that has not said is not counted).
export const chatShownIn = (windowId: number | undefined) =>
  [...views.values()].some((v) => v.shown && (windowId === undefined || v.windowId === windowId)) || (windowId !== undefined && panelShownIn(windowId));

// `from`: who asks, when not Browser; `answer`: Allow (true) or Deny from the popup, where that answers it.
export async function raiseAlert(id: string, kind: InteractionKind, opts: { message: string; where: AlertWhere; inView: boolean; from?: string; answer?: (allow: boolean) => void }): Promise<void> {
  if (!waiting.has(id)) {
    waiting.set(id, { item: { id, kind, message: opts.message, ...(opts.from && { from: opts.from }), answerable: !!opts.answer, at: Date.now() }, where: opts.where, ...(opts.answer && { answer: opts.answer }) });
    waitingChanged();
  }
  if (raised.has(id)) return;
  raised.set(id, null);
  const level = await levelNow(kind);
  if (!raised.has(id)) return; // answered meanwhile
  const what = alertOf(level, opts.inView);
  if (!what.badge && !what.notify) return void raised.delete(id);
  raised.set(id, { where: opts.where, badge: what.badge, notified: what.notify });
  if (what.badge) updateBadge();
  if (what.notify) {
    await browser.notifications
      .create(PREFIX + id, { type: 'basic', iconUrl: browser.runtime.getURL('/icon/128.png'), title: INTERACTION_DEFS[kind].title, message: opts.message, silent: true })
      .catch((e: unknown) => console.error('[alerts]', e));
    if (!raised.has(id)) void browser.notifications.clear(PREFIX + id).catch(() => undefined); // answered while it went up
  }
}

export function clearAlert(id: string): void {
  if (waiting.delete(id)) waitingChanged();
  const r = raised.get(id);
  if (!raised.delete(id)) return;
  if (r?.badge) updateBadge();
  if (r?.notified) void browser.notifications.clear(PREFIX + id).catch(() => undefined);
}

export const alertRaised = (id: string) => !!raised.get(id);
// What waits, the oldest first.
export const waitingNow = (): WaitingItem[] => [...waiting.values()].map((w) => w.item).sort((a, b) => a.at - b.at);
// Answered from the popup: only one its asker lets it answer, and only while it waits.
export function answerWaiting(id: string, allow: boolean): boolean {
  const w = waiting.get(id);
  if (!w?.answer) return false;
  w.answer(allow);
  return true;
}

// The chat that waits, shown: its tab, its window focused, and its side panel where it is one.
export async function showWhere(where: AlertWhere): Promise<void> {
  if (where.scheduledTask) return showScheduledTask(where.scheduledTask);
  let tab = where.tabId === undefined ? undefined : await browser.tabs.get(where.tabId).catch(() => undefined);
  if (!tab && where.windowId !== undefined) [tab] = await browser.tabs.query({ active: true, windowId: where.windowId }).catch(() => []);
  if (!tab) [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  if (tab?.id === undefined) return;
  await browser.tabs.update(tab.id, { active: true });
  await browser.windows.update(tab.windowId, { focused: true });
  // Whether a notification's click lets the side panel open (it needs a user gesture) is up to the
  // browser: when it does not, the tab is shown alone. A window without one: the chat on the page or in
  // a tab (open-chat).
  if (where.sidePanel) await showChat({ id: tab.id, windowId: tab.windowId }, 'alert').catch(() => undefined);
}

export function listenAlerts(): void {
  // From the extension's pages only (the toolbar popup): a page's content script neither lists nor answers.
  onRuntime(WAITING_LIST, (_m, sender) => (isExtensionPage(sender) ? { items: waitingNow() } : undefined));
  onRuntime(WAITING_ANSWER, ({ id, allow }, sender) => {
    if (!isExtensionPage(sender)) return undefined;
    return { answered: typeof id === 'string' && answerWaiting(id, allow === true) };
  });
  onRuntime(WAITING_OPEN, async ({ id }, sender) => {
    if (!isExtensionPage(sender)) return { shown: false };
    const w = typeof id === 'string' ? waiting.get(id) : undefined;
    if (!w) return { shown: false };
    await showWhere(w.where);
    return { shown: true };
  });
  browser.notifications.onClicked.addListener((nid) => {
    if (!nid.startsWith(PREFIX)) return;
    void browser.notifications.clear(nid).catch(() => undefined);
    const r = raised.get(nid.slice(PREFIX.length));
    if (r) void showWhere(r.where).catch((e: unknown) => console.error('[alerts]', e));
  });
}
