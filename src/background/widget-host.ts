// The page widget (widget/): its script registered where its actions match, its shortcuts, the
// actions of a page, the chat floating on a tab (and moved from it to the side panel), and the
// conversations it hands to the chat. A
// page's request is checked against the page it really comes from.
import { browser } from 'wxt/browser';
import { floatingChatAvailable } from '../core/build';
import { openFullChat } from '../browser/open-manager';
import { windowHasNoPanel } from '../browser/window-panel';
import { serialized } from '../storage/serial';
import { agentStore } from '../agents/profiles';
import { bestEffort } from '../core/errors';
import { onRuntime, sendTab } from '../core/runtime';
import { isExtensionPage, senderOf } from '../core/sender';
import { storageGet, storageRecord } from '../storage/area';
import { settingChanged } from '../storage/settings-select';
import { SETTINGS_KEY } from '../storage/settings-types';
import { actionOwner, actionsFor, answersInJson, askedPrompt, filledPrompt, onLoad, pageValues, readsOnItsOwn, showsBesideSelection, widgetReads } from '../widget/actions';
import { withPageText } from './widget-page-text';
import { hasSteps } from '../widget/steps';
import { ACTIONS_KEY, CHAT_HANDOFF, FLOAT_COMMAND, FLOATING_PREFIX, WIDGET_ACTIONS, WIDGET_CHATS, WIDGET_COMMAND, WIDGET_FLOAT, WIDGET_FLOATING, WIDGET_OPEN_CHAT, WIDGET_PLACES, WIDGET_STICKY, WIDGET_TO_PANEL, WIDGET_TOGGLE, STICKY_UNPIN, type ConversationPayload, type WidgetPlace, type FloatingChat, type OpenChatAction, type WidgetActionsReply } from '../widget/protocol';
import { handoff, handoffTo, type HandoffTo } from '../core/handoff';
import { actionStore, bubbleEverywhere, syncWidgetScript, wakeWidget } from '../widget/store';
import { floatOnTab } from '../widget/float';
import { grantedOneByOne } from '../page/granted';
import { floatToPanel } from './float-to-panel';
import { changePlace, loadPlaces, widgetSite } from '../widget/places';
import { keptHistory, onConversationsDeleted } from '../history/store';
import type { Message } from '../core/types';
import { pinFloating, unpinIf } from './sticky-chat';
import { noteTab } from './floating-tabs';
import { openChat } from './open-chat';
import { panelFollowsNow } from './panel-mode';
import { settingsNow } from './settings';
import { onShortcut } from './shortcuts';

// The page a widget message comes from: its tab's URL, which follows an SPA's moves (history.pushState)
// where the sender's own URL keeps the one it loaded with. Only the top frame shows the widget.
export const pageUrl = (sender: Browser.runtime.MessageSender) => sender.tab?.url ?? sender.url;

// The actions shown on a page (none while Settings → Bubble has the widget off).
export const pageActions = async (url: string | undefined) => {
  const settings = await settingsNow();
  if (settings.pageWidget?.enabled === false) return [];
  const [actions, granted, agents] = await Promise.all([actionStore.load(), grantedOneByOne(), agentStore.load()]);
  return actionsFor(actions, url, granted, agents);
};

// Whether the bubble is hidden on that page's site (its ✕): nothing of it runs there then.
export const hiddenOn = async (url: string | undefined) => {
  const site = widgetSite(url);
  return !!site && !!(await loadPlaces())[site]?.hidden;
};

// The sites a change of the places shows again (hidden before, not now).
const shownAgain = ({ oldValue, newValue }: { oldValue?: unknown; newValue?: unknown }): string[] => {
  const before = (oldValue ?? {}) as Record<string, WidgetPlace | undefined>;
  const now = (newValue ?? {}) as Record<string, WidgetPlace | undefined>;
  return Object.keys(before).filter((site) => before[site]?.hidden && !now[site]?.hidden);
};

// A model's answer in the widget, kept to open in the chat; the last few, across worker restarts.
type KeptChat = Omit<ConversationPayload, 'kind'> & { at: number };
const keptChats = () => storageRecord<KeptChat>('session', WIDGET_CHATS);
const keeping = serialized(WIDGET_CHATS); // two answers kept at once keep each other
export const keepChat = (chat: Omit<ConversationPayload, 'kind'>): Promise<string> =>
  keeping(async () => {
    const id = crypto.randomUUID();
    const recent = Object.entries(await keptChats()).sort(([, a], [, b]) => b.at - a.at).slice(0, 4);
    await browser.storage.session.set({ [WIDGET_CHATS]: Object.fromEntries([...recent, [id, { ...chat, at: Date.now() }]]) });
    return id;
  });
// An action that opens the chat: its message, sent at once in a new conversation with its agent.
const sendFromAction = async (url: string | undefined, tabId: number | undefined, req: OpenChatAction, to: HandoffTo) => {
  const action = (await pageActions(url)).find((a) => a.id === req.id && a.openChat);
  if (!action) return;
  const owner = actionOwner(action, await agentStore.load());
  if (owner === null) return;
  const values = await withPageText(action, pageValues(action, req), tabId);
  if ('error' in values) {
    console.error('[widget]', values.error);
    return;
  }
  await browser.storage.session.set({ [CHAT_HANDOFF]: handoff<ConversationPayload>({ kind: 'conversation', messages: [], send: askedPrompt(action, values), shown: filledPrompt(action, values), ...(owner && { agentId: owner.id }) }, to) });
};
const handOff = async (id: string, to: HandoffTo) => {
  const kept = (await keptChats())[id];
  if (!kept) return;
  const { at: _at, ...chat } = kept;
  await browser.storage.session.set({ [CHAT_HANDOFF]: handoff<ConversationPayload>({ kind: 'conversation', ...chat }, to) });
};

// Whether the chat floats on that tab; a closed tab's is forgotten.
const floatingOn = async (tabId: number | undefined) => tabId !== undefined && FLOATING_PREFIX + tabId in (await browser.storage.session.get(FLOATING_PREFIX + tabId));

// `stopFloating`: the run of the chat floating on a tab stops when it closes (or its tab does).
// `awayToPanel`: that run, away from a page where the chat cannot float again, for the side panel to take over.
export interface FloatingRuns {
  stopFloating: (tabId: number) => void;
  awayToPanel: (tabId: number) => { conversationId: string; history: Message[]; agentId?: string } | undefined;
}
export function hostWidget({ stopFloating, awayToPanel }: FloatingRuns) {
  const syncWidget = () => syncWidgetScript().catch((e) => console.error('[widget]', e));
  void syncWidget();
  // Reloaded or updated: the open tabs get the new widget (theirs is cut off from the extension).
  browser.runtime.onInstalled.addListener(() => void syncWidgetScript(true).catch((e) => console.error('[widget]', e)));
  browser.permissions.onAdded.addListener(() => void syncWidget());
  browser.permissions.onRemoved.addListener(() => void syncWidget());
  browser.storage.onChanged.addListener((changes, area) => {
    const toggled = settingChanged(changes[SETTINGS_KEY], (s) => s.pageWidget ?? {});
    if (area === 'local' && (ACTIONS_KEY in changes || toggled)) void syncWidget();
    // Shown again on a site (Settings → Bubble, the shortcut, the chat floated there): its open tabs get
    // the widget, which a page left while it was hidden.
    if (area === 'local' && WIDGET_PLACES in changes) for (const site of shownAgain(changes[WIDGET_PLACES])) void wakeWidget(site).catch((e) => console.error('[widget]', e));
  });
  // An agent's actions follow its sites (kept apart from it: agents/profiles) and whether it is on.
  agentStore.onChanged(() => void syncWidget());
  // The widget's shortcuts: show or hide it on this site; open or fold the chat floating there. Where it
  // is hidden, the page has none of it: the site is shown again here (its tabs get it, above).
  onShortcut((command) => {
    if (command !== WIDGET_COMMAND && command !== FLOAT_COMMAND) return;
    void browser.tabs.query({ active: true, lastFocusedWindow: true }).then(async ([tab]) => {
      if (tab?.id === undefined) return;
      // Where the chat cannot float (Firefox: core/build), full screen in a tab instead.
      if (command === FLOAT_COMMAND && !floatingChatAvailable()) return void (await openFullChat());
      if (command === FLOAT_COMMAND) return void (await floatOnTab(tab.id, { type: WIDGET_FLOAT, toggle: true }));
      if (await hiddenOn(tab.url)) await changePlace(widgetSite(tab.url), { hidden: false });
      else await bestEffort(sendTab(tab.id, { type: WIDGET_TOGGLE }), 'command');
    }).catch((e: unknown) => console.error('[widget]', e));
  });
  onRuntime(WIDGET_ACTIONS, (_msg, sender) => {
    if (!senderOf(sender).fromPage) return;
    // A window without a side panel (an installed app's): the widget floats the chat there, whatever the settings say.
    const askedNoPanel = sender.tab && floatingChatAvailable() ? windowHasNoPanel(sender.tab.windowId) : Promise.resolve(false);
    return Promise.all([pageActions(pageUrl(sender)), settingsNow(), floatingOn(sender.tab?.id), askedNoPanel]).then(
      ([actions, settings, floating, noPanel]): WidgetActionsReply => {
        if (floating && sender.tab?.id !== undefined) noteTab(sender.tab.id, 'floating', true); // for a capture's shortcut (capture/run)
        // A window without a side panel, the widget shown: what opens the chat for this tab (a capture, a
        // recording, a tab's audio) floats it there.
        if (noPanel && sender.tab?.id !== undefined && (actions.length > 0 || bubbleEverywhere(settings))) noteTab(sender.tab.id, 'noPanel', true);
        return {
          actions: actions.map((a) => {
            const reads = widgetReads(a); // {{page}}: the background reads it (widget-page-text)
            return {
              id: a.id, name: a.name, input: a.input, ...(a.icon && { icon: a.icon }), ...(a.placeholder && { placeholder: a.placeholder }),
              ...((answersInJson(a) || hasSteps(a)) && { json: true }), ...(Object.keys(reads).length && { reads }), ...(onLoad(a) && { load: true }), ...(a.openChat && { openChat: true }),
              ...(readsOnItsOwn(a) && { readsAloud: true }), ...(showsBesideSelection(a) && { besideSelection: true }),
            };
          }),
          ...(bubbleEverywhere(settings) && { always: true }),
          ...(floating && floatingChatAvailable() && { floating: true }), // never where it cannot float (Firefox)
          ...(noPanel && { noPanel: true }),
        };
      },
      (e): WidgetActionsReply => {
        console.error('[widget]', e);
        return { actions: [] };
      },
    );
  });
  onRuntime(WIDGET_FLOATING, (msg, sender) => {
    const tabId = sender.tab?.id;
    if (!senderOf(sender).fromPage || tabId === undefined) return;
    const key = FLOATING_PREFIX + tabId;
    // Opened: the conversation it showed in this tab, if any, goes on.
    const keep = async () => browser.storage.session.set({ [key]: (await storageGet<FloatingChat>('session', key)) ?? {} });
    noteTab(tabId, 'floating', msg.open); // for a capture's shortcut (capture/run)
    // Its page lets no frame run: no chat floats there, so a window without a side panel gets the chat full screen in a tab.
    // Its run goes on, away (the agent may have brought the tab here: an image its server sandboxed), for
    // the side panel to take over once asked from that page (WIDGET_OPEN_CHAT).
    if (msg.blocked) noteTab(tabId, 'framesBlocked', true);
    else if (!msg.open) stopFloating(tabId); // closed: its run stops
    return (msg.open ? keep() : browser.storage.session.remove(key))
      .catch((e) => console.error('[widget]', e))
      .then(() => ({}));
  });
  onRuntime(WIDGET_OPEN_CHAT, (msg, sender) => {
    const tab = sender.tab;
    if (!senderOf(sender).fromPage || tab?.id === undefined) return;
    // Right away, inside the listener: the click's gesture only lasts that long. The answer to go
    // on with waits for the panel, also when it could not be opened (the user opens it). With the
    // chat floating on that tab, it goes there instead; with the chat's pin off, to the tab's panel.
    const { chat, action, floating } = msg;
    // Where the chat cannot float (Firefox), the page opens it full screen in a tab, with what it carries:
    // the frame would lack the APIs the chat needs, and the browser's sidebar opens only from a click in
    // the extension's own pages (the toolbar button's popup), never from a page's.
    if (!floatingChatAvailable()) {
      const to = handoffTo({ full: true });
      if (chat) void handOff(chat, to);
      if (action) void sendFromAction(pageUrl(sender), tab.id, action, to).catch((e) => console.error('[widget]', e));
      return openFullChat().then(() => ({ opened: true }), (e: unknown) => (console.error('[widget]', e), { opened: false }));
    }
    // The chat on the page when the page says it floats; else the side panel, and in a window without one
    // (an installed app's: the widget floats the chat there, so asked only where the page lets no frame
    // run) full screen in a tab, with what it carries (open-chat).
    const { to, opened } = openChat({ id: tab.id, windowId: tab.windowId }, { by: 'widget-open-chat', onPage: !!floating, unfold: false });
    // The chat no longer floating here (its page lets no frame run) with its run away: that conversation,
    // its turn still going on or done, goes to the side panel, which takes the run over.
    const away = !floating && !chat && !action ? awayToPanel(tab.id) : undefined;
    if (away) void to.then((t) => browser.storage.session.set({ [CHAT_HANDOFF]: handoff<ConversationPayload>({ kind: 'conversation', messages: keptHistory(away.history), conversationId: away.conversationId, ...(away.agentId && { agentId: away.agentId }) }, t) })).catch((e: unknown) => console.error('[widget]', e));
    if (chat) void to.then((t) => handOff(chat, t)).catch((e: unknown) => console.error('[widget]', e));
    if (action) void to.then((t) => sendFromAction(pageUrl(sender), tab.id, action, t)).catch((e: unknown) => console.error('[widget]', e));
    return opened.then((yes) => ({ opened: yes }));
  });
  onRuntime(WIDGET_STICKY, (msg, sender) => {
    const tab = sender.tab;
    if (!senderOf(sender).fromPage || tab?.id === undefined || typeof msg.on !== 'boolean') return;
    return pinFloating({ id: tab.id, incognito: tab.incognito }, msg.on).then((sticky) => ({ sticky }), (e: unknown) => {
      console.error('[widget]', e);
      return { sticky: false };
    });
  });
  onRuntime(STICKY_UNPIN, (msg, sender) => {
    if (!isExtensionPage(sender) || typeof msg.conversationId !== 'string') return;
    return unpinIf([msg.conversationId]).then(() => ({}), (e: unknown) => (console.error('[widget]', e), {}));
  });
  onConversationsDeleted((ids) => void unpinIf(ids).catch((e: unknown) => console.error('[widget]', e)));
  // "Open in the side panel" on the floating chat's bar: right away, inside the listener, as above.
  onRuntime(WIDGET_TO_PANEL, (_msg, sender) => {
    const tab = sender.tab;
    if (!senderOf(sender).fromPage || tab?.id === undefined) return;
    return floatToPanel({ id: tab.id, windowId: tab.windowId }, panelFollowsNow());
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    void browser.storage.session.remove(FLOATING_PREFIX + tabId);
    stopFloating(tabId);
  });
}
