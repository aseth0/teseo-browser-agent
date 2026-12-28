import { beforeEach, describe, expect, it, vi } from 'vitest';

// Where the chat for a tab opens (capture/plan chatPlace), from every opener (background/open-chat): the
// panel's shortcut and a notification's click too, in a window without a side panel (an installed
// app's, a popup), get the chat floated on the page or full screen in a tab; a tab's own panel opened
// there with the pin off is not noted (core/side-panel tabPanel:).
vi.stubGlobal('__FIREFOX__', false);
let floats = true; // what the page's widget answers when told to float the chat
let follows = true;
const windowTypes: Record<number, string> = { 2: 'normal', 3: 'app' };
const tabs = {
  sendMessage: vi.fn(async (_t: number, _m: unknown) => ({ floated: floats })),
  get: vi.fn(async (id: number) => ({ id, windowId: id === 7 ? 3 : 2, url: 'https://app.example.com/' })),
};
const sidePanel = { open: vi.fn(async (_o: unknown) => undefined), setOptions: vi.fn(async (_o: unknown) => undefined) };
const session = { set: vi.fn(async (_v: Record<string, unknown>) => undefined), remove: vi.fn(async (_k: string) => undefined) };
vi.mock('wxt/browser', () => ({
  browser: { tabs, sidePanel, windows: { get: async (id: number) => ({ id, type: windowTypes[id] }) }, storage: { session, local: { get: async () => ({}) } } },
}));
const openFullChat = vi.fn(async () => undefined);
vi.mock('../src/browser/open-manager', () => ({ openFullChat }));
vi.mock('../src/background/panel-mode', () => ({ panelFollowsNow: () => follows }));
vi.mock('../src/background/panel-windows', () => ({ panelShownIn: () => false }));
let shortcut: ((command: string, tab?: { id?: number; windowId: number }) => void) | undefined;
vi.mock('../src/background/shortcuts', () => ({ onShortcut: (f: typeof shortcut) => void (shortcut = f) }));
const onPage = new Set<number>();
vi.mock('../src/background/floating-tabs', () => ({ chatOnPage: (id: number) => onPage.has(id) }));
const { listenPanelShortcut, openChat, showChat } = await import('../src/background/open-chat');
const { chatPlace } = await import('../src/capture/plan');
const { typeHasNoPanel } = await import('../src/browser/window-panel');
const { PANEL_COMMAND } = await import('../src/core/side-panel');
const { WIDGET_FLOAT } = await import('../src/widget/protocol');

const app = { id: 7, windowId: 3 };
const normal = { id: 5, windowId: 2 };
const settled = () => new Promise((r) => setTimeout(r, 10));
listenPanelShortcut();

beforeEach(() => {
  vi.clearAllMocks();
  floats = true;
  follows = true;
  onPage.clear();
});

describe('chatPlace, the one rule', () => {
  it('the chat on the page first; then the side panel; without one, floated or full screen', () => {
    expect(chatPlace({ onPage: true, noPanel: false, floats: false })).toBe('floating');
    expect(chatPlace({ onPage: false, noPanel: false, floats: true })).toBe('panel');
    expect(chatPlace({ onPage: false, noPanel: true, floats: true })).toBe('floating');
    expect(chatPlace({ onPage: false, noPanel: true, floats: false })).toBe('full');
  });
  it("a window's type: only a normal one has a side panel", () => {
    expect(typeHasNoPanel('app')).toBe(true);
    expect(typeHasNoPanel('popup')).toBe(true);
    expect(typeHasNoPanel('normal')).toBe(false);
    expect(typeHasNoPanel(undefined)).toBe(false);
  });
});

describe('openChat', () => {
  it('a window without a side panel, the pin off: the tab is not noted as having a panel of its own', async () => {
    follows = false;
    expect(await openChat(app).to).toEqual({ tab: 7 });
    await settled();
    expect(sidePanel.open).toHaveBeenCalledWith({ tabId: 7 }); // inside the gesture, before the window is known
    expect(session.remove).toHaveBeenLastCalledWith('tabPanel:7');
  });
  it('a normal window: the side panel, noted', async () => {
    follows = false;
    expect(await openChat(normal).to).toEqual({ panelTab: 5 });
    await settled();
    expect(session.set).toHaveBeenCalledWith({ 'tabPanel:5': true });
    expect(session.remove).not.toHaveBeenCalled();
  });
});

describe("the panel's shortcut", () => {
  it('in a normal window: the side panel, even with the chat floating on the page', async () => {
    onPage.add(5);
    shortcut!(PANEL_COMMAND, normal);
    expect(sidePanel.open).toHaveBeenCalledWith({ windowId: 2 });
    await settled();
    expect(openFullChat).not.toHaveBeenCalled();
  });
  it("in an installed app's window: the chat floated on the page, else full screen in a tab", async () => {
    shortcut!(PANEL_COMMAND, app);
    await settled();
    expect(tabs.sendMessage).toHaveBeenCalledWith(7, { type: WIDGET_FLOAT });
    expect(openFullChat).not.toHaveBeenCalled();
    floats = false;
    shortcut!(PANEL_COMMAND, app);
    await settled();
    expect(openFullChat).toHaveBeenCalledTimes(1);
  });
});

describe("a notification's click", () => {
  it('a normal window: its side panel', async () => {
    await showChat(normal, 'alert');
    expect(sidePanel.open).toHaveBeenCalledWith({ windowId: 2 });
  });
  it("an installed app's window: the chat on the page (unfolded, or floated), else full screen in a tab; never the side panel", async () => {
    onPage.add(7);
    await showChat(app, 'watch');
    expect(tabs.sendMessage).toHaveBeenCalledWith(7, { type: WIDGET_FLOAT });
    onPage.clear();
    floats = false;
    await showChat(app, 'watch');
    expect(openFullChat).toHaveBeenCalledTimes(1);
    expect(sidePanel.open).not.toHaveBeenCalled();
  });
});
