import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEvent } from './fakes/browser';

// A tab in a window without a side panel (an installed app's) whose page lets no frame run: the widget
// is there, but no chat can float on it. What opens the chat for that tab (a screenshot, a stopped
// recording, a tab's audio) goes to the chat full screen in a tab, never to a floating chat that
// cannot exist (background/floating-tabs, widget/no-panel).
vi.stubGlobal('__FIREFOX__', false);
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
let floats = false; // what the page's widget answers when told to float the chat: false where frames run nothing
const tabs = {
  captureVisibleTab: vi.fn(async (_w: number, _o: unknown) => PNG),
  sendMessage: vi.fn(async (_t: number, m: { type: string }) => (m.type === WIDGET_FLOAT ? { floated: floats } : undefined)),
  get: vi.fn(async (id: number) => ({ id, windowId: 3, url: 'https://app.example.com/' })),
  onUpdated: fakeEvent(),
  onRemoved: fakeEvent(),
  onAttached: fakeEvent(),
};
const sidePanel = { open: vi.fn(async (_o: unknown) => undefined), setOptions: vi.fn(async () => undefined) };
const session = { set: vi.fn(async (_v: Record<string, unknown>) => undefined) };
const windows = { get: vi.fn(async (id: number) => ({ id, type: id === 3 ? 'app' : 'normal' })) };
vi.mock('wxt/browser', () => ({
  browser: { tabs, sidePanel, windows, scripting: { executeScript: vi.fn(async () => undefined) }, storage: { session, local: { get: async () => ({}) } }, permissions: { contains: async () => true } },
}));
const openFullChat = vi.fn(async () => undefined);
vi.mock('../src/browser/open-manager', () => ({ openFullChat }));
vi.mock('../src/devtools/cdp', () => ({ withDebugger: async () => Promise.reject(new Error('off')) }));
vi.mock('../src/core/image', () => ({ shrinkImage: async () => ({ mediaType: 'image/jpeg', data: 'small' }) }));
vi.mock('../src/capture/area', () => ({ crop: async (b: Blob) => b, dragArea: () => null }));
vi.mock('../src/background/panel-mode', () => ({ panelFollowsNow: () => true }));
vi.mock('../src/background/panel-windows', () => ({ panelShownIn: () => false }));
vi.mock('../src/background/shortcuts', () => ({ onShortcut: () => undefined }));
const { chatOnPage, listenFloatingTabs, noteTab } = await import('../src/background/floating-tabs');
const { startCapture } = await import('../src/capture/run');
const { chatRoute, openChat } = await import('../src/background/open-chat');
const { CHAT_ATTACH } = await import('../src/capture/protocol');
const { WIDGET_FLOAT } = await import('../src/widget/protocol');

listenFloatingTabs();
const tab = { id: 7, windowId: 3 };
const deps = { chatOnPage, panelFollowsNow: () => true, panelShownIn: () => false, settingsNow: async () => ({}) };
const handedTo = () => session.set.mock.calls.at(-1)?.[0][CHAT_ATTACH] as { tab?: number; full?: true } | undefined;
// As background/widget-host marks it: the widget asked for its actions (the window has no side panel),
// then its chat's frame ran nothing (WIDGET_FLOATING open: false, blocked).
const framesBlockedThere = () => {
  noteTab(7, 'noPanel', true);
  noteTab(7, 'floating', false);
  noteTab(7, 'framesBlocked', true);
};

beforeEach(() => {
  vi.clearAllMocks();
  floats = false;
  tabs.onUpdated.emit(7, { status: 'loading' }); // a page loaded afresh: nothing known of it
});

describe("a page that lets no frame run, in an installed app's window", () => {
  it('a screenshot: to the chat full screen in a tab', async () => {
    framesBlockedThere();
    await startCapture('visible', tab, {}, deps);
    expect(openFullChat).toHaveBeenCalledTimes(1);
    expect(handedTo()).toMatchObject({ full: true });
    expect(handedTo()).not.toHaveProperty('tab');
  });
  it("a stopped recording (recording-host) or a tab's audio stopped from a click, or audio sent once transcribed (audio-host): to the full-screen chat", async () => {
    framesBlockedThere();
    expect(await openChat(tab).to).toEqual({ full: true });
    expect(await chatRoute(7)).toEqual({ full: true });
    expect(openFullChat).toHaveBeenCalledTimes(2);
  });
  it('where frames run, the chat floated on the page gets them, as before', async () => {
    floats = true;
    noteTab(7, 'noPanel', true);
    await startCapture('visible', tab, {}, deps);
    expect(handedTo()).toMatchObject({ tab: 7 });
    expect(await openChat(tab).to).toEqual({ tab: 7 });
    expect(await chatRoute(7)).toEqual({ tab: 7 });
    expect(openFullChat).not.toHaveBeenCalled();
  });
});
