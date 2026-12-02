// What tools.read_more reads on from, kept in the session's storage too: a background that started
// again still has it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { KEPT_INDEX_KEY, keptKey, sessionKeptStore, STORED_CHARS } = await import('../src/background/kept-store');
const { clearKept, cutAndKeep, KEPT_CONVERSATIONS, keptText, readKept, restoreKept, setKeptStore } = await import('../src/core/kept-results');

const settled = () => new Promise((r) => setTimeout(r, 0));
const idIn = (s: string) => /with id "([^"]+)"/.exec(s)![1]!;
const long = (n = 30) => 'x'.repeat(n);

afterEach(() => {
  clearKept();
  setKeptStore(undefined);
  storage.reset();
});

describe('kept results in the session storage', () => {
  it('reads on after the background started again, from where the last part ended', async () => {
    setKeptStore(sessionKeptStore);
    const id = idIn(cutAndKeep('0123456789abcdefghij', 'toolResult', { conversationId: 'c1', source: 'web.read', max: 8 }));
    readKept('c1', id, 4); // the next part, read before it slept
    await settled();
    clearKept(); // the service worker started again
    expect(keptText('c1', id)).toBeUndefined();
    await restoreKept('c1');
    expect(keptText('c1', id)).toMatchObject({ source: 'web.read', next: 12 });
    expect(readKept('c1', id, 4)!.part).toContain('cdef');
  });

  it('keeps nothing of a run without a conversation, and loads nothing over what is in memory', async () => {
    setKeptStore(sessionKeptStore);
    cutAndKeep(long(), 'toolResult', { source: 't', max: 8 });
    const id = idIn(cutAndKeep(long(), 'toolResult', { conversationId: 'c1', source: 't', max: 8 }));
    await settled();
    expect(Object.keys(storage.session.data).sort()).toEqual([KEPT_INDEX_KEY, keptKey('c1')]);
    storage.session.data[keptKey('c1')] = [];
    await restoreKept('c1');
    expect(keptText('c1', id)).toBeDefined();
  });

  it('drops the conversations past the latest ones, also those of a background that is gone', async () => {
    setKeptStore(sessionKeptStore);
    cutAndKeep(long(), 'toolResult', { conversationId: 'before', source: 't', max: 8 });
    await settled();
    clearKept();
    for (let i = 0; i < KEPT_CONVERSATIONS; i++) cutAndKeep(long(), 'toolResult', { conversationId: `c${i}`, source: 't', max: 8 });
    await settled();
    expect(storage.session.data[KEPT_INDEX_KEY]).toEqual(Array.from({ length: KEPT_CONVERSATIONS }, (_, i) => `c${i}`));
    expect(keptKey('before') in storage.session.data).toBe(false);
  });

  it('stores the latest texts that fit, and goes on when the storage refuses', async () => {
    setKeptStore(sessionKeptStore);
    const big = 'y'.repeat(STORED_CHARS - 10);
    const first = idIn(cutAndKeep(big, 'toolResult', { conversationId: 'c1', source: 't', max: 8 }));
    const second = idIn(cutAndKeep(big, 'toolResult', { conversationId: 'c1', source: 't', max: 8 }));
    await settled();
    expect((storage.session.data[keptKey('c1')] as { id: string }[]).map((e) => e.id)).toEqual([second]);
    expect(keptText('c1', first)).toBeDefined(); // still in memory
    vi.spyOn(storage.session, 'set').mockRejectedValueOnce(new Error('QUOTA_BYTES quota exceeded'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(() => cutAndKeep(long(), 'toolResult', { conversationId: 'c2', source: 't', max: 8 })).not.toThrow();
    await settled();
    vi.restoreAllMocks();
  });
});
