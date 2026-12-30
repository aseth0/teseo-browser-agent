// The model's notifications to the user (the tool user.notify): each one a system notification, a line in the
// toolbar popup (storage.session, tools/user/notices) and its conversation unread (history/read-marks), unless
// the user has that chat in front of them: on screen (its own page says so, ui/useShowsConversation), in the
// window that has the focus. At most one a minute by conversation goes as it is; those that follow show as a
// count on it. The popup's line stays until it is opened or dismissed, counted on the toolbar icon
// (background/badge); the system notification also goes once its chat comes in front.
// Opened (either way), the conversation shows where it is: its row in the Agents Panel, the chat that has it
// open, else the side panel of the tab it worked on. One of the Agents Panel, or one the browser lets no side
// panel open for (it needs a click's gesture), opens in that panel.
import { browser } from 'wxt/browser';
import { openManager } from '../browser/open-manager';
import { bestEffort } from '../core/errors';
import { handoff } from '../core/handoff';
import { CHAT_SHOWING, NOTICE_DISMISS, NOTICE_OPEN, NOTICE_SEEN } from '../core/protocol';
import { askRuntime, onRuntime } from '../core/runtime';
import { isExtensionPage } from '../core/sender';
import type { Message, NotifyOutcome } from '../core/types';
import { sleep, withTimeout } from '../core/util';
import { noteHappening } from '../history/read-marks';
import { listConversations, loadConversation, onConversationsDeleted, titleOf, type Conversation } from '../history/store';
import { plainTitle } from '../history/title-links';
import { noticeHappening } from '../history/unread';
import { MANAGER_SHOW } from '../manager/protocol';
import { storageGet } from '../storage/area';
import { serialized } from '../storage/serial';
import { listedNotices, moreLine, noticesOf, USER_NOTICES, withNotice, withSeen, type NoticeText, type UserNotice } from '../tools/user/notices';
import { CHAT_HANDOFF, type ConversationPayload } from '../widget/protocol';
import { showWhere } from './alerts';
import { setBadgePart } from './badge';
import { clearNotification, notifyAs, updateNotification } from './notify';
import { chatRoute, showChat } from './open-chat';
import { showOpenChat } from './show-open-chat';

const PREFIX = 'ba-user-notice:';
const ANSWER_MS = 1000; // a page that does not answer (frozen in the background) does not show it
const TAKEN_MS = 400; // a side panel open already takes a conversation handed to it in this long

const load = async () => noticesOf(await storageGet<unknown>('session', USER_NOTICES));
const serial = serialized('user-notices');
const change = <T,>(edit: (all: UserNotice[]) => { all: UserNotice[]; result: T }): Promise<T> =>
  serial(async () => {
    const was = await load();
    const { all, result } = edit(was);
    if (all !== was) {
      await browser.storage.session.set({ [USER_NOTICES]: all });
      setBadgePart('notices', listedNotices(all).length);
    }
    return result;
  });

// Whether the user has that conversation in front of them now.
async function inFront(conversationId: string): Promise<boolean> {
  const w = await browser.windows.getLastFocused().catch(() => undefined);
  if (!w?.focused || w.id === undefined) return false; // another app is in front
  return !!(await withTimeout(askRuntime({ type: CHAT_SHOWING, conversationId, inWindow: w.id }, 'user-notices'), ANSWER_MS, () => undefined));
}

const nameOf = async (conversationId: string, history: Message[]) => {
  const saved = (await bestEffort(listConversations(), 'user-notices'))?.find((c) => c.id === conversationId);
  return plainTitle(saved?.title ?? titleOf(history));
};

export async function notifyUser({ conversationId, tabId, history, ...said }: NoticeText & { conversationId: string; tabId?: number; history: Message[] }): Promise<NotifyOutcome> {
  if (await inFront(conversationId)) return { kind: 'in-view' };
  const conversation = await nameOf(conversationId, history);
  const { notice, seconds } = await change((all) => {
    const next = withNotice(all, { id: crypto.randomUUID(), conversationId, conversation, at: Date.now(), ...said, ...(tabId !== undefined && { tabId }) });
    return { all: next.all, result: next };
  });
  const more = moreLine(notice);
  const shown = { title: notice.title, message: [notice.message, more].filter(Boolean).join('\n'), contextMessage: notice.conversation };
  await (seconds === undefined ? notifyAs(PREFIX + notice.id, shown) : updateNotification(PREFIX + notice.id, shown));
  await bestEffort(noteHappening(conversationId, noticeHappening(notice, more, Date.now())), 'read-marks');
  return seconds === undefined ? { kind: 'sent' } : { kind: 'grouped', seconds };
}

// Seen, by what `which` picks: out of the popup's list, their system notifications gone.
async function seen(which: (n: UserNotice) => boolean): Promise<void> {
  const ids = await change((all) => ({ all: withSeen(all, which), result: all.filter((n) => !n.seen && which(n)).map((n) => n.id) }));
  await Promise.all(ids.map((id) => clearNotification(PREFIX + id)));
}
// Those whose chat is in front now (`of`: only that conversation): their system notifications go. Their lines
// in the popup stay, until the user opens or dismisses them.
async function seeInFront(of?: string): Promise<void> {
  const listed = listedNotices(await load());
  for (const id of new Set(listed.map((n) => n.conversationId))) {
    if ((of !== undefined && of !== id) || !(await inFront(id))) continue;
    await Promise.all(listed.filter((n) => n.conversationId === id).map((n) => clearNotification(PREFIX + n.id)));
  }
}

const showInManager = async (conversationId: string) => {
  await browser.storage.session.set({ [MANAGER_SHOW]: { conversationId, at: Date.now() } });
  await openManager();
};

// A saved conversation of a tab's chat, open in none, handed to the chat of that tab (or of the active one, once
// it is gone). False: no chat took it.
async function showOnTab(conv: Conversation, tabId: number | undefined): Promise<boolean> {
  const own = tabId === undefined ? undefined : await browser.tabs.get(tabId).catch(() => undefined);
  const tab = own ?? (await browser.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []))[0];
  if (tab?.id === undefined) return false;
  await browser.tabs.update(tab.id, { active: true });
  await browser.windows.update(tab.windowId, { focused: true });
  const to = await chatRoute(tab.id);
  const given = handoff<ConversationPayload>({ kind: 'conversation', messages: conv.history, conversationId: conv.id, ...(conv.agentId && { agentId: conv.agentId }) }, to);
  await browser.storage.session.set({ [CHAT_HANDOFF]: given });
  try {
    await showChat({ id: tab.id, windowId: tab.windowId }, 'notice');
    return true;
  } catch {
    // The browser let no side panel open: one open already may have taken it all the same.
    await sleep(TAKEN_MS);
    const left = await storageGet<{ at?: number }>('session', CHAT_HANDOFF);
    if (left?.at !== given.at) return true;
    await browser.storage.session.remove(CHAT_HANDOFF);
    return false;
  }
}

async function showConversation({ conversationId, tabId }: Pick<UserNotice, 'conversationId' | 'tabId'>): Promise<void> {
  if (await showOpenChat(conversationId)) return;
  const conv = await loadConversation(conversationId);
  if (!conv) return showWhere({ tabId, sidePanel: true }); // not saved: its tab
  if (conv.origin === 'manager' || !(await showOnTab(conv, tabId))) await showInManager(conversationId);
}

async function open(id: string): Promise<boolean> {
  const notice = (await load()).find((n) => n.id === id);
  if (!notice) return false;
  await seen((n) => n.conversationId === notice.conversationId);
  await showConversation(notice);
  return true;
}

export function listenUserNotices(): void {
  // Those left from before the worker slept: counted again.
  void bestEffort(load().then((all) => { const n = listedNotices(all).length; if (n) setBadgePart('notices', n); }), 'user-notices');
  // From the extension's pages only (the popup, the chats): never a page's content script.
  onRuntime(NOTICE_OPEN, ({ id }, sender) => (isExtensionPage(sender) ? open(id).then((shown) => ({ shown })) : { shown: false }));
  onRuntime(NOTICE_DISMISS, ({ id }, sender) => {
    if (isExtensionPage(sender)) void bestEffort(seen((n) => n.id === id), 'user-notices');
  });
  onRuntime(NOTICE_SEEN, ({ conversationId }, sender) => {
    if (isExtensionPage(sender)) void bestEffort(seeInFront(conversationId), 'user-notices');
  });
  // Back to a window where its chat shows.
  browser.windows.onFocusChanged.addListener((windowId) => {
    if (windowId !== browser.windows.WINDOW_ID_NONE) void bestEffort(seeInFront(), 'user-notices');
  });
  onConversationsDeleted((ids) => void bestEffort(seen((n) => ids.includes(n.conversationId)), 'user-notices'));
  browser.notifications.onClicked.addListener((nid) => {
    if (!nid.startsWith(PREFIX)) return;
    void clearNotification(nid);
    void open(nid.slice(PREFIX.length)).catch((e: unknown) => console.error('[user-notices]', e));
  });
}
