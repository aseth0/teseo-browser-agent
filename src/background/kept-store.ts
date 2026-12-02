// The texts kept for tools.read_more (core/kept-results), in the browser's session storage besides the
// background's memory: a service worker that slept and started again still has them (not after the
// browser closes: the store is the session's, in memory, never on disk). One key per conversation, and
// one with the conversations kept, oldest first; of a conversation, the latest texts that fit in
// STORED_CHARS (the session's storage is small, and shared with the watches and the tabs' panels).
import { browser } from 'wxt/browser';
import { bestEffort } from '../core/errors';
import type { KeptStore, KeptText } from '../core/kept-results';
import { KEPT_CONVERSATIONS } from '../core/kept-results';
import { storageList } from '../storage/area';
import { serialized } from '../storage/serial';

export const KEPT_INDEX_KEY = 'keptResults';
export const keptKey = (conversationId: string) => `${KEPT_INDEX_KEY}:${conversationId}`;
export const STORED_CHARS = 600_000; // of one conversation's texts

const changing = serialized('kept-results');

// The latest of the entries whose texts fit together, in their order.
function fitting(entries: KeptText[]): KeptText[] {
  let room = STORED_CHARS;
  const from = entries.findLastIndex((e) => (room -= e.text.length) < 0) + 1;
  return entries.slice(from);
}

export const sessionKeptStore: KeptStore = {
  save(conversationId, entries) {
    const stored = fitting(entries);
    void bestEffort(
      changing(async () => {
        const index = (await storageList<string>('session', KEPT_INDEX_KEY)).filter((id) => id !== conversationId);
        const gone = index.splice(0, Math.max(0, index.length + 1 - KEPT_CONVERSATIONS));
        if (gone.length) await browser.storage.session.remove(gone.map(keptKey));
        await browser.storage.session.set({ [KEPT_INDEX_KEY]: [...index, conversationId], [keptKey(conversationId)]: stored });
      }),
      'kept-results',
    );
  },
  drop(conversationId) {
    void bestEffort(
      changing(async () => {
        const index = await storageList<string>('session', KEPT_INDEX_KEY);
        await browser.storage.session.remove(keptKey(conversationId));
        await browser.storage.session.set({ [KEPT_INDEX_KEY]: index.filter((id) => id !== conversationId) });
      }),
      'kept-results',
    );
  },
  load: async (conversationId) => (await bestEffort(storageList<KeptText>('session', keptKey(conversationId)), 'kept-results')) ?? [],
};
