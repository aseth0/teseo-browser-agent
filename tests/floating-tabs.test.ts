import { describe, expect, it, vi } from 'vitest';
import { fakeEvent } from './fakes/browser';

// Which tabs have the chat floating on the page they show now: known at once, for the capture's
// shortcut, which must open the side panel before awaiting anything.
const onUpdated = fakeEvent<(tabId: number, change: { status?: string; url?: string }) => void>();
const onRemoved = fakeEvent<(tabId: number) => void>();
const onAttached = fakeEvent<(tabId: number) => void>();
const stored: Record<string, unknown> = { 'floating:5': {}, 'floating:6': {}, other: 1 };
vi.mock('wxt/browser', () => ({ browser: { tabs: { onUpdated, onRemoved, onAttached }, storage: { session: { get: async () => stored } } } }));
// (storage keeps the keys of the last worker, as it would: they are not read)
const { chatOnPage, listenFloatingTabs, noteTab } = await import('../src/background/floating-tabs');

describe('floating tabs', () => {
  it('none after the worker starts, though storage keeps the keys (they outlive the page): the side panel opens', async () => {
    listenFloatingTabs();
    await new Promise((r) => setTimeout(r, 10));
    expect(chatOnPage(5)).toBe(false);
    expect(chatOnPage(6)).toBe(false);
  });
  it('marked by the widget, forgotten when it closes', () => {
    noteTab(3, 'floating', true);
    expect(chatOnPage(3)).toBe(true);
    noteTab(3, 'floating', false);
    expect(chatOnPage(3)).toBe(false);
  });
  it('a page loading in the tab has no widget yet; a move inside the page (SPA) keeps it', () => {
    noteTab(3, 'floating', true);
    onUpdated.emit(3, { url: 'https://shop.example.com/b' });
    expect(chatOnPage(3)).toBe(true);
    onUpdated.emit(3, { status: 'loading' });
    expect(chatOnPage(3)).toBe(false);
  });
  it("a tab in a window without a side panel (an installed app's): the chat for it is the one on its page, open or not", () => {
    noteTab(8, 'noPanel', true);
    expect(chatOnPage(8)).toBe(true);
    noteTab(8, 'floating', false); // its chat closed: still the only one it can have
    expect(chatOnPage(8)).toBe(true);
    onUpdated.emit(8, { status: 'loading' });
    expect(chatOnPage(8)).toBe(false);
    noteTab(8, 'noPanel', true);
    onRemoved.emit(8);
    expect(chatOnPage(8)).toBe(false);
  });
  it("in such a window, a page that lets no frame run: no chat on its page, until another page loads", () => {
    noteTab(10, 'noPanel', true);
    noteTab(10, 'floating', false); // the widget found out: its frame ran nothing
    noteTab(10, 'framesBlocked', true);
    expect(chatOnPage(10)).toBe(false);
    noteTab(10, 'noPanel', true); // its actions asked again on the same page (an SPA's move)
    expect(chatOnPage(10)).toBe(false);
    onUpdated.emit(10, { status: 'loading' });
    noteTab(10, 'noPanel', true);
    expect(chatOnPage(10)).toBe(true);
  });
  it('a tab moved to another window: no longer known to have no side panel; its open chat stays', () => {
    noteTab(11, 'noPanel', true);
    onAttached.emit(11);
    expect(chatOnPage(11)).toBe(false);
    noteTab(12, 'floating', true);
    onAttached.emit(12);
    expect(chatOnPage(12)).toBe(true);
  });
  it('a closed tab is forgotten', () => {
    noteTab(4, 'floating', true);
    onRemoved.emit(4);
    expect(chatOnPage(4)).toBe(false);
  });
});
