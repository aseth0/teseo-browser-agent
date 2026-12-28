// A new tab watch is saved only while fewer than the most allowed run, judged as it is saved: two
// started at once cannot both pass the limit.
import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';
import type { Watch } from '../src/watches/store';

const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
const { addLine, loadWatches, LOG_LINES, saveNewWatch, saveStart, takeNews, unreadOf } = await import('../src/watches/store');

const watch = (id: string): Watch => ({ id, tabId: 1, spec: { gone: 'x' }, notify: true, wake: 'never', setBy: 'agent', origin: 'https://shop.example.com', title: 't', createdAt: 0, expiresAt: 1 });
const tooMany = (n: number) => new Error(`${n} running`);

describe('saveNewWatch', () => {
  it('keeps to the most allowed, also for two at once', async () => {
    const both = await Promise.allSettled([saveNewWatch(watch('a'), 1, tooMany), saveNewWatch(watch('b'), 1, tooMany)]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await loadWatches()).toHaveLength(1);
  });
});

describe("a watch's log", () => {
  it('keeps the latest lines, counts those the model has not got, and gives them once', async () => {
    await storage.session.set({ watches: [watch('l')] });
    await saveStart('l', { text: '0', path: 'b' });
    await addLine('l', '0'); // the same text again: no line
    expect(unreadOf((await loadWatches())[0]!).lines).toEqual([]);
    for (let i = 1; i <= LOG_LINES + 5; i++) await addLine('l', String(i));
    const was = (await takeNews('l'))!;
    expect(was.log).toHaveLength(LOG_LINES);
    expect(unreadOf(was)).toMatchObject({ dropped: 5 });
    expect(was.log!.at(-1)).toMatchObject({ from: String(LOG_LINES + 4), text: String(LOG_LINES + 5) });
    expect(unreadOf((await takeNews('l'))!).lines).toEqual([]);
  });
});
