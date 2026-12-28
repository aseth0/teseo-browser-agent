// The open tabs a site's page may be in (mentions, "+ New agent"): the normal windows' and the
// installed apps' (PWA), never a popup's.
import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';

const tabs = [{ id: 1, type: 'normal' }, { id: 2, type: 'app' }, { id: 3, type: 'popup' }, { id: 4, type: 'normal' }];
let query = async ({ windowType }: { windowType?: string }): Promise<{ id: number }[]> => tabs.filter((t) => t.type === windowType).map(({ id }) => ({ id }));
const browser = fakeBrowser(fakeStorage());
Object.assign(browser, { tabs: { query: (q: { windowType?: string }) => query(q) } });
vi.mock('wxt/browser', () => ({ browser }));
const { webTabs } = await import('../src/browser/web-tabs');

describe('webTabs', () => {
  it("lists the normal windows' tabs, then the installed apps'", async () => {
    expect((await webTabs()).map((t) => t.id)).toEqual([1, 4, 2]);
  });
  it('lists a tab once where the browser answers every query alike', async () => {
    const before = query;
    query = async () => [{ id: 1 }, { id: 2 }];
    expect((await webTabs()).map((t) => t.id)).toEqual([1, 2]);
    query = before;
  });
  it('keeps the normal ones where the browser has no app windows to ask for', async () => {
    const before = query;
    query = async (q) => (q.windowType === 'app' ? Promise.reject(new Error('Invalid value')) : before(q));
    expect((await webTabs()).map((t) => t.id)).toEqual([1, 4]);
    query = before;
  });
});
