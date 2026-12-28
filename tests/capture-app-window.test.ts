import { beforeEach, describe, expect, it, vi } from 'vitest';

// A screenshot of a tab in a window without a side panel (an installed app's), which the worker did not
// know yet (just started) or whose page shows no widget: the chat floated on the page gets it, or else
// the chat full screen in a tab; never a side panel that cannot show.
vi.stubGlobal('__FIREFOX__', false);
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
let widget = true; // the page shows the widget, which floats the chat when told to
let windowType = 'app';
const tabs = {
  captureVisibleTab: vi.fn(async (_w: number, _o: unknown) => PNG),
  sendMessage: vi.fn(async (_t: number, m: { type: string }) => (m.type === WIDGET_FLOAT && widget ? { floated: true } : undefined)),
  get: vi.fn(async (id: number) => ({ id, url: 'https://mail.example.com/' })),
};
const sidePanel = { open: vi.fn(async (_o: unknown) => undefined), setOptions: vi.fn(async () => undefined) };
const session = { set: vi.fn(async (_v: Record<string, unknown>) => undefined) };
const local = { get: vi.fn(async () => ({})) };
const windows = { get: vi.fn(async (id: number) => ({ id, type: windowType })) };
vi.mock('wxt/browser', () => ({ browser: { tabs, sidePanel, windows, scripting: { executeScript: vi.fn(async () => undefined) }, storage: { session, local }, permissions: { contains: async () => true } } }));
const openFullChat = vi.fn(async () => undefined);
vi.mock('../src/browser/open-manager', () => ({ openFullChat }));
vi.mock('../src/devtools/cdp', () => ({ withDebugger: async () => Promise.reject(new Error('off')) }));
vi.mock('../src/core/image', () => ({ shrinkImage: async () => ({ mediaType: 'image/jpeg', data: 'small' }) }));
vi.mock('../src/capture/area', () => ({ crop: async (b: Blob) => b, dragArea: () => null }));
const { startCapture } = await import('../src/capture/run');
const { CHAT_ATTACH } = await import('../src/capture/protocol');
const { WIDGET_FLOAT } = await import('../src/widget/protocol');

const tab = { id: 7, windowId: 3 };
const deps = { chatOnPage: () => false, panelFollowsNow: () => true, panelShownIn: () => false, settingsNow: async () => ({}) };
const handedTo = () => session.set.mock.calls.at(-1)?.[0][CHAT_ATTACH] as { tab?: number; full?: true; payload: { images: unknown[] } } | undefined;
beforeEach(() => {
  widget = true;
  windowType = 'app';
  vi.clearAllMocks();
});

describe("a capture in an installed app's window", () => {
  it('goes to the chat floated on its page', async () => {
    await startCapture('visible', tab, {}, deps);
    expect(handedTo()).toMatchObject({ tab: 7, payload: { images: [{ data: 'small' }] } });
    expect(openFullChat).not.toHaveBeenCalled();
  });
  it('a page without the widget: to the chat full screen in a tab', async () => {
    widget = false;
    await startCapture('visible', tab, {}, deps);
    expect(openFullChat).toHaveBeenCalledTimes(1);
    expect(handedTo()).toMatchObject({ full: true, payload: { images: [{ data: 'small' }] } });
    expect(handedTo()).not.toHaveProperty('tab');
  });
  it('in a normal window: the side panel, as ever', async () => {
    windowType = 'normal';
    await startCapture('visible', tab, {}, deps);
    expect(sidePanel.open).toHaveBeenCalledWith({ windowId: 3 });
    expect(handedTo()).not.toHaveProperty('tab');
    expect(handedTo()).not.toHaveProperty('full');
    expect(openFullChat).not.toHaveBeenCalled();
  });
});
