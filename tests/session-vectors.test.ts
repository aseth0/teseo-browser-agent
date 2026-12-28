// The session store's vectors (session-store/vectors) last one browser session: the first use, or the
// worker's start, after the browser started empties what an earlier one left.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
const db = vi.hoisted(() => ({ records: new Map<string, unknown>(), cleared: 0 }));
vi.mock('../src/memory/vector-db', () => ({
  vectorDb: () => ({
    keys: async () => [...db.records.keys()],
    get: async (ids: string[]) => ids.map((id) => db.records.get(id)),
    write: async (records: { itemId: string }[]) => records.forEach((r) => db.records.set(r.itemId, r)),
    delete: async (ids: string[]) => ids.forEach((id) => db.records.delete(id)),
    clear: async () => {
      db.cleared++;
      db.records.clear();
    },
  }),
}));

beforeEach(() => {
  vi.resetModules();
  storage.reset();
  db.records.clear();
  db.cleared = 0;
});

const target = { providerId: 'p1', model: 'embed', endpoint: 'e1' };

describe('session vectors', () => {
  it('the worker’s start empties what an earlier browser session left, once', async () => {
    db.records.set('old', { itemId: 'old' });
    const { forgetEarlierSessionVectors } = await import('../src/session-store/vectors');
    await forgetEarlierSessionVectors();
    expect(db.records.size).toBe(0);
    await forgetEarlierSessionVectors();
    expect(db.cleared).toBe(1);
  });

  it('a worker started again in the same browser session keeps them', async () => {
    const first = await import('../src/session-store/vectors');
    await first.saveSessionVectors(target, [{ hash: 'h1', vector: [1, 2] }]);
    vi.resetModules();
    const again = await import('../src/session-store/vectors');
    await again.forgetEarlierSessionVectors();
    expect((await again.sessionVectors(target, ['h1'])).get('h1')).toEqual(Float32Array.from([1, 2]));
    expect(db.cleared).toBe(1);
  });
});
