import { beforeEach, describe, expect, it, vi } from 'vitest';

// What was to go to the side panel, for a tab whose window has none (an installed app's): to the chat
// floated on its page, or else, where the page shows no widget, to the chat full screen in a tab.
vi.stubGlobal('__FIREFOX__', false);
let widget = true;
const windowTypes: Record<number, string> = { 2: 'normal', 3: 'app' };
const tabs = {
  sendMessage: vi.fn(async (_t: number, _m: unknown) => (widget ? { floated: true } : undefined)),
  get: vi.fn(async (id: number) => (id === 9 ? Promise.reject(new Error('No tab with id: 9.')) : { id, windowId: id === 7 ? 3 : 2, url: 'https://mail.example.com/' })),
};
const windows = { get: async (id: number) => ({ id, type: windowTypes[id] }) };
vi.mock('wxt/browser', () => ({ browser: { tabs, windows, storage: { local: { get: async () => ({}) } } } }));
const openFullChat = vi.fn(async () => undefined);
vi.mock('../src/browser/open-manager', () => ({ openFullChat }));
const { chatWithoutPanel } = await import('../src/widget/no-panel');

beforeEach(() => {
  widget = true;
  vi.clearAllMocks();
});

describe('chatWithoutPanel', () => {
  it("an installed app's window: the chat floated on the tab's page", async () => {
    expect(await chatWithoutPanel({ id: 7, windowId: 3 }, {})).toEqual({ tab: 7 });
    expect(openFullChat).not.toHaveBeenCalled();
  });
  it('the window found from the tab alone', async () => {
    expect(await chatWithoutPanel({ id: 7 }, { panelTab: 7 })).toEqual({ tab: 7 });
  });
  it('a page that shows no widget: the chat full screen in a tab', async () => {
    widget = false;
    expect(await chatWithoutPanel({ id: 7, windowId: 3 }, {})).toEqual({ full: true });
    expect(openFullChat).toHaveBeenCalledTimes(1);
  });
  it('a normal window, a tab gone, or a chat on the page already: as it was', async () => {
    expect(await chatWithoutPanel({ id: 5, windowId: 2 }, { panelTab: 5 })).toEqual({ panelTab: 5 });
    expect(await chatWithoutPanel({ id: 9 }, {})).toEqual({});
    expect(await chatWithoutPanel({ id: 7, windowId: 3 }, { tab: 7 })).toEqual({ tab: 7 });
    expect(await chatWithoutPanel({ id: 7, windowId: 3 }, { full: true })).toEqual({ full: true });
    expect(tabs.sendMessage).not.toHaveBeenCalled();
    expect(openFullChat).not.toHaveBeenCalled();
  });
});
