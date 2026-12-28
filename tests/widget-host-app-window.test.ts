import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEvent } from './fakes/browser';

// A window without a side panel (an installed app's, a popup): the background tells the widget, which
// floats the chat there whatever the settings say; asked for the side panel from there (a page that
// lets no frame run), it opens the chat full screen in a tab, with what it carries.
const open = vi.fn(async (_o: unknown) => undefined);
const onMessage = fakeEvent<(msg: unknown, sender: unknown, reply: (r: unknown) => void) => unknown>();
const event = () => fakeEvent();
const session: Record<string, unknown> = {};
const windowTypes: Record<number, string> = { 2: 'normal', 3: 'app', 4: 'popup' };
vi.mock('wxt/browser', () => ({
  browser: {
    runtime: { onMessage, onInstalled: event(), getURL: (p: string) => `chrome-extension://ext${p}` },
    permissions: { onAdded: event(), onRemoved: event() },
    storage: {
      onChanged: event(),
      local: { get: async () => ({}) },
      session: {
        get: async (key: string | string[]) => Object.fromEntries([key].flat().filter((k) => k in session).map((k) => [k, session[k]])),
        set: async (items: Record<string, unknown>) => void Object.assign(session, items),
        remove: async () => undefined,
      },
    },
    commands: { onCommand: event() },
    // The widget of a page that lets no frame run: it cannot float the chat.
    tabs: { onRemoved: event(), sendMessage: vi.fn(async () => ({ floated: false })), get: async (id: number) => ({ id, url: 'https://shop.example.com/' }) },
    windows: {
      get: async (id: number) => {
        if (!(id in windowTypes)) throw new Error(`No window with id: ${id}.`);
        return { id, type: windowTypes[id] };
      },
    },
    sidePanel: { open },
  },
}));
const openFullChat = vi.fn(async () => undefined);
vi.mock('../src/browser/open-manager', () => ({ openFullChat }));
vi.mock('../src/widget/store', () => ({ syncWidgetScript: async () => undefined, actionStore: { load: async () => [] }, bubbleEverywhere: () => true }));
vi.mock('../src/page/granted', () => ({ grantedOneByOne: async () => [] }));
vi.mock('../src/agents/profiles', () => ({ agentStore: { load: async () => [], onChanged: () => undefined } }));
vi.mock('../src/background/settings', () => ({ settingsNow: async () => ({}) }));
vi.mock('../src/background/panel-mode', () => ({ panelFollowsNow: () => true }));
vi.mock('../src/background/panel-windows', () => ({ panelShownIn: () => false }));
vi.mock('../src/background/floating-tabs', () => ({ noteTab: vi.fn() }));
const { hostWidget, keepChat } = await import('../src/background/widget-host');
const { CHAT_HANDOFF, WIDGET_ACTIONS, WIDGET_OPEN_CHAT } = await import('../src/widget/protocol');

hostWidget({ stopFloating: () => undefined, awayToPanel: () => undefined });
const page = (windowId: number) => ({ tab: { id: 7, windowId, url: 'https://shop.example.com/' }, frameId: 0, url: 'https://shop.example.com/' });
const ask = (msg: unknown, windowId: number) => new Promise((resolve) => onMessage.emit(msg, page(windowId), resolve));
const settle = () => new Promise((r) => setTimeout(r, 10));
const handed = () => session[CHAT_HANDOFF] as { full?: true; tab?: number } | undefined;

beforeEach(() => {
  for (const k of Object.keys(session)) delete session[k];
  vi.clearAllMocks();
});

describe('the widget is told its window has no side panel', () => {
  it("in an installed app's window and in a popup", async () => {
    expect(await ask({ type: WIDGET_ACTIONS }, 3)).toMatchObject({ noPanel: true });
    expect(await ask({ type: WIDGET_ACTIONS }, 4)).toMatchObject({ noPanel: true });
  });
  it('not in a normal window, nor in one the browser cannot find', async () => {
    expect(await ask({ type: WIDGET_ACTIONS }, 2)).not.toHaveProperty('noPanel');
    expect(await ask({ type: WIDGET_ACTIONS }, 9)).not.toHaveProperty('noPanel');
  });
});

describe('the chat asked for from a page', () => {
  it("in an installed app's window: full screen in a tab, with what it carries", async () => {
    const chat = await keepChat({ messages: [] });
    expect(await ask({ type: WIDGET_OPEN_CHAT, chat }, 3)).toEqual({ opened: true });
    await settle();
    expect(openFullChat).toHaveBeenCalledTimes(1);
    expect(handed()).toMatchObject({ full: true });
  });
  it('floating there: that chat, no tab opened', async () => {
    const chat = await keepChat({ messages: [] });
    expect(await ask({ type: WIDGET_OPEN_CHAT, chat, floating: true }, 3)).toEqual({ opened: true });
    await settle();
    expect(openFullChat).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(handed()).toMatchObject({ tab: 7 });
    expect(handed()).not.toHaveProperty('full');
  });
  it("in a normal window: the side panel, inside the click", async () => {
    const asked = ask({ type: WIDGET_OPEN_CHAT }, 2);
    expect(open).toHaveBeenCalledWith({ windowId: 2 }); // before anything is awaited
    expect(await asked).toEqual({ opened: true });
    expect(openFullChat).not.toHaveBeenCalled();
  });
});
