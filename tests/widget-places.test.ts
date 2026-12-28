// The widget's place per site (widget/places): one record written for the widgets of several tabs (by the
// background: background/page-values) and by Settings → Bubble, each change made inside one lock.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';

// Slow reads, so two read-modify-writes overlap unless they take turns.
const storage = fakeStorage({ delayMs: 5 });
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
const { changePlace, forgetChatPlaces, loadPlaces } = await import('../src/widget/places');

beforeEach(() => storage.reset());

describe('widget places', () => {
  it('kept together with the others made at once', async () => {
    const [place] = await Promise.all([changePlace('a.example.com', { x: 1 }), changePlace('b.example.com', { hidden: true }), forgetChatPlaces(), changePlace('a.example.com', { y: 2 })]);
    expect(place).toEqual({ x: 1 });
    expect(await loadPlaces()).toEqual({ 'a.example.com': { x: 1, y: 2 }, 'b.example.com': { hidden: true } });
  });
});

describe('widgetSite', () => {
  it("is the page's host, with its port, as the widget keys its place and the background checks it", async () => {
    const { widgetSite } = await import('../src/widget/places');
    expect(widgetSite('https://shop.example.com/cart?x=1')).toBe('shop.example.com');
    expect(widgetSite('http://localhost:8080/')).toBe('localhost:8080');
    expect(widgetSite(undefined)).toBe('');
    expect(widgetSite('not a url')).toBe('');
  });
});
