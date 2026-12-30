import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/core/types';
import type { Watch } from '../src/watches/store';
import { fakeBrowser, fakeStorage } from './fakes/browser';

// What is kept of each saved conversation to say it is unread: beside the history, under a key of its own.
const storage = fakeStorage();
vi.mock('wxt/browser', () => ({
  browser: fakeBrowser(storage, { alarms: { clear: async () => true }, tabs: { get: async () => undefined }, runtime: { getURL: (p: string) => p } }),
}));
vi.mock('../src/page/bridge', () => ({ callPage: async () => null }));
vi.mock('../src/watches/tab-holds', () => ({ tabHolds: { watchEnded: async () => undefined } }));
const { deleteConversations, listConversations, saveConversation } = await import('../src/history/store');
const { loadReadMarks, markRead, markUnread, noteHappening, READ_MARKS_KEY } = await import('../src/history/read-marks');
const { unreadOf } = await import('../src/history/unread');
const { WATCHES_KEY } = await import('../src/watches/store');
const { endWatch } = await import('../src/watches/run');

const history: Message[] = [{ role: 'user', parts: [{ type: 'text', text: 'Hi' }] }];
const save = (id: string) => saveConversation({ id, history, createdAt: 1, updatedAt: 1 });
const news = { at: 10, kind: 'answer' as const, text: 'Done.' };
beforeEach(() => storage.reset());

describe('the read marks', () => {
  it('keep what happened in a saved conversation until it is read, without touching the conversation', async () => {
    await save('a');
    const before = structuredClone([storage.local.data.convIndex, storage.local.data['conv:a']]);
    await noteHappening('a', news);
    expect(unreadOf((await loadReadMarks()).a)).toEqual({ text: 'Done.', failed: false });
    await markRead('a');
    expect(unreadOf((await loadReadMarks()).a)).toBeUndefined();
    expect([storage.local.data.convIndex, storage.local.data['conv:a']]).toEqual(before);
  });

  it('keep nothing of a conversation that is not saved (a temporary one)', async () => {
    await noteHappening('gone', news);
    await markUnread('gone');
    expect(storage.local.data[READ_MARKS_KEY]).toBeUndefined();
  });

  it('go with their conversation, also one an older build deleted', async () => {
    await save('a');
    await save('b');
    await noteHappening('a', news);
    await noteHappening('b', news);
    await deleteConversations(['a']);
    expect(Object.keys(await loadReadMarks())).toEqual(['b']);
    storage.local.data.convIndex = [];
    await save('c');
    await noteHappening('c', news);
    expect(Object.keys(await loadReadMarks())).toEqual(['c']);
  });

  it('are written only when they change', async () => {
    await save('a');
    await noteHappening('a', news);
    await markRead('a');
    const written = vi.spyOn(storage.local, 'set');
    await markRead('a');
    await markRead('nothing-known');
    expect(written).not.toHaveBeenCalled();
    written.mockRestore();
  });

  it('are none when what is stored is not theirs', async () => {
    storage.local.data[READ_MARKS_KEY] = { a: 'x', b: { last: { at: 'soon' } }, c: { unread: true } };
    expect(await loadReadMarks()).toEqual({ c: { unread: true } });
  });

  it('are left as they are when the conversation is saved again', async () => {
    await save('a');
    await markUnread('a');
    await save('a');
    expect((await listConversations())).toHaveLength(1);
    expect((await loadReadMarks()).a).toEqual({ unread: true });
  });
});

describe('a tab watch that ends', () => {
  const watch = { id: 'w', tabId: 1, conversationId: 'a', spec: { gone: 'x' }, wake: 'never', notify: false, origin: 'https://example.com', title: 'T', createdAt: 1, expiresAt: 2, setBy: 'agent' } as unknown as Watch;
  it('leaves its conversation unread, saying how; cancelled, it does not', async () => {
    await save('a');
    storage.session.data[WATCHES_KEY] = [watch];
    await endWatch('w', { kind: 'cancelled' });
    expect(await loadReadMarks()).toEqual({});
    storage.session.data[WATCHES_KEY] = [watch];
    await endWatch('w', { kind: 'timeout' });
    expect(unreadOf((await loadReadMarks()).a)).toEqual({ text: 'The watch ended: time is up', failed: false });
  });
});
