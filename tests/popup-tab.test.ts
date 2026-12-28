// The toolbar popup's page: from an installed app's window (PWA), that window's own tab; from a normal
// one, the active tab of the last focused normal window, as the side panel's.
import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';

vi.stubGlobal('__FIREFOX__', false);
const normal = { id: 1, type: 'normal', tabs: [{ id: 10, active: true, url: 'https://shop.example.com/' }] };
let own: { id: number; type?: string; tabs?: { id: number; active: boolean; url: string }[] } | undefined;
const browser = fakeBrowser(fakeStorage(), {
  runtime: { getURL: (path: string) => `chrome-extension://ext${path}` },
  windows: {
    getCurrent: async () => own ?? Promise.reject(new Error('No current window')),
    getLastFocused: async () => normal,
  },
});
vi.mock('wxt/browser', () => ({ browser }));
const { popupTab } = await import('../src/ui/active-tab');

describe('popupTab', () => {
  it("opened from an installed app's window: its own active tab", async () => {
    own = { id: 2, type: 'app', tabs: [{ id: 20, active: true, url: 'https://mail.example.com/' }] };
    expect((await popupTab())?.id).toBe(20);
  });
  it('opened from a normal window: the last focused normal window\'s', async () => {
    own = { id: 1, type: 'normal', tabs: [{ id: 11, active: true, url: 'https://other.example.com/' }] };
    expect((await popupTab())?.id).toBe(10);
  });
  it('where its own window cannot be asked about: the same', async () => {
    own = undefined;
    expect((await popupTab())?.id).toBe(10);
  });
});
