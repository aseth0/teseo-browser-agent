// Whether this chat shows, for the background to alert only when it does not (background/session-alerts):
// its page visible (the side panel open, its tab the window's active one, the window not minimized) and,
// floating, its frame on the page (folded, the frame is hidden: the bubble's "!" says it waits). A chat
// of the Agents Panel shows while that panel's tab does: its row's mark says which one waits.
// Whether the user has the chat itself on screen (chatOnScreen, for its conversation to be read:
// history/read-marks) asks more of those: that its row is the one shown, its iframe not `hidden` (the
// page keeps the others loaded, and their own document counts as visible).
import { browser } from 'wxt/browser';
import type { ChatPlace, ChatView } from '../../core/protocol';
import { panelTabOf } from '../../core/side-panel';
import { floatingTab, FLOATING, FULL, MANAGER } from '../../ui/floating-frame';

let windowId: number | undefined;
let onPage = true; // floating: its frame not hidden
let started = false;
const listeners = new Set<(v: ChatView) => void>();

export const chatViewNow = (): ChatView => ({
  shown: document.visibilityState === 'visible' && onPage,
  ...(windowId !== undefined && { windowId }),
  ...(MANAGER && { agentsPanel: true }),
});

const changed = () => {
  const v = chatViewNow();
  for (const l of listeners) l(v);
};

function start() {
  if (started) return;
  started = true;
  document.addEventListener('visibilitychange', changed);
  // Where it is, for a notification's click to show it: unknown where this page cannot ask.
  void Promise.resolve()
    .then(() => browser.windows.getCurrent())
    .then((w) => {
      windowId = w.id;
      changed();
    }, () => undefined);
  if (FLOATING && typeof IntersectionObserver === 'function') {
    new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (!last || last.isIntersecting === onPage) return;
      onPage = last.isIntersecting;
      changed();
    }).observe(document.documentElement);
  }
}

// Told of each change; returns the removal.
export function watchChatView(onChange: (v: ChatView) => void): () => void {
  start();
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

const rowFrame = () => (MANAGER ? window.frameElement : null);
export const chatOnScreen = (): boolean => chatViewNow().shown && !rowFrame()?.hasAttribute('hidden');
// Told whenever that may have changed; returns the removal.
export function watchOnScreen(onChange: () => void): () => void {
  const off = watchChatView(onChange);
  const frame = rowFrame();
  const observer = frame ? new MutationObserver(onChange) : undefined;
  if (frame) observer?.observe(frame, { attributes: true, attributeFilter: ['hidden'] });
  return () => {
    off();
    observer?.disconnect();
  };
}

// Where this chat is, to bring it to the front (background/user-notices): the tab it floats on or is full screen
// in, its tab's side panel, or its window's.
export async function chatPlaceNow(): Promise<ChatPlace> {
  if (FLOATING) return { tabId: (await floatingTab())?.id, sidePanel: true };
  if (FULL) return { tabId: (await browser.tabs.getCurrent())?.id };
  const tabId = panelTabOf(location.search);
  return { ...(tabId !== undefined && { tabId }), ...(windowId !== undefined && { windowId }), sidePanel: true };
}
