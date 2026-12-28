// The tabs the chat's agent works with (background/agent-tab): browser.navigate opens a page in a new tab in the
// background, or again in one the agent opened, never in the user's nor the one it works on; only
// browser.switch_to_tab moves it to another tab.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';

const open = new Set<number>([7, 8]); // the user's tabs
const browser = fakeBrowser(fakeStorage(), {
  tabs: { get: async (id: number) => (open.has(id) ? { id } : Promise.reject(new Error(`No tab with id: ${id}.`))) },
});
vi.mock('wxt/browser', () => ({ browser }));
let next = 30;
const created: { url: string; opts: unknown }[] = [];
vi.mock('../src/page/background-tab', () => ({
  createBackgroundTab: vi.fn(async (url: string, opts: unknown) => {
    created.push({ url, opts });
    const id = next++;
    open.add(id);
    return id;
  }),
}));
const { AGENT_TABS, openedTabs, workingTab } = await import('../src/background/agent-tab');

describe("the chat agent's tabs", () => {
  beforeEach(async () => {
    await browser.storage.session.clear();
    created.length = 0;
    next = 30;
    open.clear();
    open.add(7);
    open.add(8);
  });

  it('a navigation opens a new tab in the background, and the agent stays on its tab', async () => {
    const moved = vi.fn();
    const work = workingTab(7, { conversationId: 'c1', web: { muteTabs: true }, moved });
    expect(await work.open('https://a.example.com/')).toEqual({ tabId: 30, opened: true });
    // In the user's tab's window, not muted (a page for the user to see once shown).
    expect(created).toEqual([{ url: 'https://a.example.com/', opts: { web: { muteTabs: false }, agentTab: 7 } }]);
    expect(work.id).toBe(7);
    expect(moved).not.toHaveBeenCalled();
    // Another without a tab named: one more.
    expect(await work.open('https://b.example.com/')).toEqual({ tabId: 31, opened: true });
    expect(await openedTabs('c1')).toEqual([30, 31]);
  });

  it('loads again in a tab it opened, also in a later turn, never in the user\'s or the one it works on', async () => {
    await workingTab(7, { conversationId: 'c1', moved: () => {} }).open('https://a.example.com/');
    const later = workingTab(7, { conversationId: 'c1', moved: () => {} });
    expect(await later.open('https://b.example.com/', 30)).toEqual({ tabId: 30, opened: false });
    // The user's tabs, the one it works on: a new tab instead.
    expect(await later.open('https://c.example.com/', 8)).toEqual({ tabId: 31, opened: true });
    expect(await later.open('https://c.example.com/', 7)).toEqual({ tabId: 32, opened: true });
    // Another conversation's: not its own.
    expect((await workingTab(7, { conversationId: 'c2', moved: () => {} }).open('https://d.example.com/', 30)).tabId).toBe(33);
    expect((await browser.storage.session.get(AGENT_TABS))[AGENT_TABS]).toEqual({ c1: [30, 31, 32], c2: [33] });
    // Closed by the user: a new one.
    open.delete(30);
    expect(await later.open('https://e.example.com/', 30)).toEqual({ tabId: 34, opened: true });
  });

  it('browser.switch_to_tab moves it, and the chat is told; once on a tab it opened, navigating there opens another', async () => {
    const moved = vi.fn();
    const work = workingTab(7, { moved });
    const { tabId } = await work.open('https://a.example.com/');
    work.workOn(tabId);
    work.workOn(tabId);
    expect(work.id).toBe(30);
    expect(moved.mock.calls).toEqual([[30]]);
    // Without a conversation id, the run keeps its own; the one it works on is left as it is.
    expect(await work.open('https://b.example.com/', 30)).toEqual({ tabId: 31, opened: true });
    expect(await work.open('https://c.example.com/', 31)).toEqual({ tabId: 31, opened: false });
  });

  it('a row with no page: the tab it opens is the one it works on, blank until its first navigation loads there', async () => {
    const moved = vi.fn();
    const work = workingTab(undefined, { conversationId: 'row', moved });
    open.add(44);
    await work.adopt(44);
    expect(work.id).toBe(44);
    expect(moved.mock.calls).toEqual([[44]]);
    expect(await work.open('https://a.example.com/')).toEqual({ tabId: 44, opened: false });
    expect(await work.open('https://b.example.com/')).toEqual({ tabId: 30, opened: true });
  });
});
