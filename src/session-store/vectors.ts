// The vectors of the session store's parts (session-store/meaning), in a database of their own that no
// older build opens. For this browser session only: the worker's start, or its first use, after the
// browser started empties it (a mark in storage.session, which the browser empties when it closes). At
// most SESSION_VECTORS_MOST, the oldest dropped first. A record's id is when it was written, then the
// server, the model and the hash of the exact text sent: a part read again, in any conversation, is not
// sent again. Only the ids are read to find what is there, then only the vectors wanted.
import { browser } from 'wxt/browser';
import { vectorDb } from '../memory/vector-db';

export const SESSION_VECTOR_DB = 'browser-agent-session-vectors';
export const SESSION_VECTORS_MOST = 20_000;
const SINCE = 'sessionVectorsSince'; // in storage.session

let opened: ReturnType<typeof vectorDb> | undefined;
const db = () => (opened ??= vectorDb(SESSION_VECTOR_DB)); // on first use

let ready: Promise<void> | undefined;
const emptiedThisSession = () =>
  (ready ??= (async () => {
    if ((await browser.storage.session.get(SINCE))[SINCE]) return;
    await db().clear();
    await browser.storage.session.set({ [SINCE]: Date.now() });
  })().catch((e: unknown) => {
    ready = undefined; // tried again next time
    throw e;
  }));

// At the worker's start (background/memory-index): an earlier browser session's vectors do not wait for the
// store to be used again, which may be never.
export const forgetEarlierSessionVectors = (): Promise<void> => emptiedThisSession();

export interface VectorTarget {
  providerId: string;
  model: string;
  endpoint: string; // memory/semantic endpointHash
}
const whatOf = (t: VectorTarget, hash: string) => `${t.providerId}|${t.model}|${t.endpoint}|${hash}`;
const STAMP = 10; // base 36 milliseconds, padded: ids sort by when they were written
const stamp = () => Date.now().toString(36).padStart(STAMP, '0');

// The vectors stored for these hashes with this target, by hash.
export async function sessionVectors(t: VectorTarget, hashes: string[]): Promise<Map<string, Float32Array>> {
  await emptiedThisSession();
  const ids = new Map((await db().keys()).map((id) => [id.slice(STAMP + 1), id]));
  const wanted = [...new Set(hashes)].flatMap((h) => {
    const id = ids.get(whatOf(t, h));
    return id ? [[h, id] as const] : [];
  });
  if (!wanted.length) return new Map();
  const records = await db().get(wanted.map(([, id]) => id));
  return new Map(wanted.flatMap(([h], i) => (records[i] ? [[h, records[i].vector] as const] : [])));
}

export async function saveSessionVectors(t: VectorTarget, entries: { hash: string; vector: number[] }[]): Promise<void> {
  if (!entries.length) return;
  await emptiedThisSession();
  const at = stamp();
  await db().write(entries.map((e) => ({ itemId: `${at}|${whatOf(t, e.hash)}`, providerId: t.providerId, model: t.model, endpoint: t.endpoint, dimensions: e.vector.length, hash: e.hash, vector: Float32Array.from(e.vector) })));
  const ids = (await db().keys()).sort();
  if (ids.length > SESSION_VECTORS_MOST) await db().delete(ids.slice(0, ids.length - SESSION_VECTORS_MOST));
}
