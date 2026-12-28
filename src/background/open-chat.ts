// The chat for a tab, opened where capture/plan chatPlace says: the one on its page, unfolded; else the
// side panel, at once, inside the gesture (a click's message, a shortcut); a window without a side panel,
// which only an ask can tell, then gets the chat floated on its page or full screen in a tab
// (widget/no-panel). For a stopped recording (background/recording-host), a tab's audio (audio-host),
// the bubble (widget-host), the panel's shortcut, and a notification's click (alerts, watches).
import { openFullChat } from '../browser/open-manager';
import { windowHasNoPanel } from '../browser/window-panel';
import { chatPlace, chatTarget } from '../capture/plan';
import { floatingChatAvailable } from '../core/build';
import { bestEffort } from '../core/errors';
import { sendTab } from '../core/runtime';
import { openSidePanel, PANEL_COMMAND } from '../core/side-panel';
import { chatWithoutPanel } from '../widget/no-panel';
import { floatOnTab } from '../widget/float';
import { WIDGET_FLOAT, type HandoffTo } from '../widget/protocol';
import { chatOnPage } from './floating-tabs';
import { panelFollowsNow } from './panel-mode';
import { panelShownIn } from './panel-windows';
import { onShortcut } from './shortcuts';

type Tab = { id: number; windowId: number };
export interface ChatOpened {
  to: Promise<HandoffTo>; // where what is handed over goes, once the window is known
  opened: Promise<boolean>; // whether a chat opened (the side panel may refuse: no gesture left)
}

// Inside the gesture: nothing awaited before the side panel opens. `by`: what asked, for the panel's
// trace. `shown`: the window's panel shows already where the browser hosts it in a tab (panel-windows),
// and opening it would close it. `onPage`: the chat on the tab's page is the one (chatOnPage; the bubble
// says it of its own, `unfold` false: it opens it itself); false for what asks for the side panel
// itself (its shortcut).
export function openChat(tab: Tab, { by = 'open-chat', shown = panelShownIn(tab.windowId), onPage = chatOnPage(tab.id), unfold = true }: { by?: string; shown?: boolean; onPage?: boolean; unfold?: boolean } = {}): ChatOpened {
  const follows = panelFollowsNow();
  const { panel, to } = chatTarget(tab.id, onPage, follows);
  if (!panel) {
    if (unfold) void bestEffort(sendTab(tab.id, { type: WIDGET_FLOAT }), 'chat');
    return { to: Promise.resolve(to), opened: Promise.resolve(true) };
  }
  const opened = openSidePanel(tab, follows, shown, by).then(() => true, (e: unknown) => (console.error('[chat]', e), false));
  const settled = chatWithoutPanel(tab, to).catch((e: unknown) => (console.error('[chat]', e), to));
  return { to: settled, opened: settled.then((t) => (t.full || t.tab !== undefined ? true : opened)) };
}

// Where the chat for a tab is, for what is handed over with no gesture to open one (a recording or a
// tab's audio that stopped by itself): the one on its page, else the side panel, else as widget/no-panel.
export const chatRoute = (tabId: number): Promise<HandoffTo> => chatWithoutPanel({ id: tabId }, chatTarget(tabId, chatOnPage(tabId), panelFollowsNow()).to);

// The chat shown for a tab after a notification's click, whose gesture, if any, the browser decides:
// the window asked first, so that one without a side panel gets the chat on its page or in a tab.
export async function showChat(tab: Tab, by: string): Promise<void> {
  const noPanel = floatingChatAvailable() && (await windowHasNoPanel(tab.windowId));
  const onPage = chatOnPage(tab.id);
  const place = chatPlace({ onPage, noPanel, floats: noPanel && !onPage ? await floatOnTab(tab.id) : true });
  if (place === 'full') return void (await openFullChat());
  if (place === 'floating') {
    if (onPage) await bestEffort(sendTab(tab.id, { type: WIDGET_FLOAT }), 'chat'); // else floated above
    return;
  }
  await openSidePanel(tab, panelFollowsNow(), panelShownIn(tab.windowId), by);
}

// The panel's shortcut (the toolbar button opens a popup): right away, while the key's gesture lasts; in
// a window without a side panel, the chat on the page or in a tab.
export function listenPanelShortcut() {
  onShortcut((command, tab) => {
    if (command !== PANEL_COMMAND || tab?.id === undefined) return;
    void openChat({ id: tab.id, windowId: tab.windowId }, { by: 'shortcut', shown: false, onPage: false }).to.catch((e: unknown) => console.error('[side panel]', e));
  });
}
