// The files of a session, as they were: what you attach to a message (its original bytes, not the text or
// the smaller JPEG the model gets) and the text files the model writes, by conversation and name, for
// browser.attach_file to give a page. In the extension's own IndexedDB (its pages and its worker share it,
// no content script can open it), and only until the browser starts again: the background empties it
// then (clearSessionFiles), and drops a conversation's when it is deleted.
import { browser } from 'wxt/browser';

const DB = 'browser-agent-session-files';
const STORE = 'files';
export const MAX_SESSION_FILES_BYTES = 200 * 1024 * 1024; // all of them together: the oldest go first

// Where a file came from, as the confirmation card says it.
export type SessionFileOrigin = 'attached' | 'created' | 'screenshot';
export interface SessionFile {
  conversationId: string;
  name: string;
  type: string;
  size: number;
  origin: SessionFileOrigin;
  at: number;
  blob: Blob;
}
export type SessionFileInfo = Omit<SessionFile, 'blob' | 'conversationId'>;

const trusted = () => globalThis.location?.origin === new URL(browser.runtime.getURL('/')).origin;
const keyOf = (conversationId: string, name: string) => [conversationId, name];

let db: Promise<IDBDatabase> | undefined;
const open = () =>
  (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: ['conversationId', 'name'] }).createIndex('conversation', 'conversationId');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open the session files.'));
  }).catch((e: unknown) => {
    db = undefined;
    throw e;
  }));

async function run<T>(mode: IDBTransactionMode, body: (store: IDBObjectStore) => IDBRequest | void): Promise<T> {
  if (!trusted()) throw new Error("Session files are only read in the extension's own pages.");
  const tx = (await open()).transaction(STORE, mode);
  const req = body(tx.objectStore(STORE));
  return new Promise<T>((resolve, reject) => {
    tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('The session files failed.'));
  });
}

// Every file, each without its bytes, oldest first.
async function all(conversationId?: string): Promise<SessionFile[]> {
  const files = await run<SessionFile[]>('readonly', (s) => (conversationId === undefined ? s.getAll() : s.index('conversation').getAll(conversationId)));
  return files.sort((a, b) => a.at - b.at);
}

const info = ({ name, type, size, origin, at }: SessionFile): SessionFileInfo => ({ name, type, size, origin, at });

export const listSessionFiles = async (conversationId: string): Promise<SessionFileInfo[]> => (await all(conversationId)).map(info);

export const getSessionFile = (conversationId: string, name: string) => run<SessionFile | undefined>('readonly', (s) => s.get(keyOf(conversationId, name)));

// "photo.png", or "photo (2).png" when the conversation has one by that name already.
export function freeName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const clean = name.trim().replace(/[\\/]/g, '_') || 'file';
  if (!used.has(clean)) return clean;
  const dot = clean.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ''];
  for (let n = 2; ; n++) if (!used.has(`${stem} (${n})${ext}`)) return `${stem} (${n})${ext}`;
}

// Keeps the files under names of their own in the conversation (freeName) and returns those names, in
// order. `replace`: a name taken already is replaced instead (a text file the model writes again).
export async function keepSessionFiles(conversationId: string, files: { name: string; blob: Blob; origin: SessionFileOrigin }[], { replace = false } = {}): Promise<string[]> {
  const taken = new Set((await all(conversationId)).map((f) => f.name));
  const kept = files.map(({ name, blob, origin }, i): SessionFile => {
    const own = replace ? name.trim() || 'file' : freeName(name, taken);
    taken.add(own);
    return { conversationId, name: own, type: blob.type || 'application/octet-stream', size: blob.size, origin, at: Date.now() + i, blob };
  });
  await run<void>('readwrite', (s) => void kept.forEach((f) => s.put(f)));
  await trim();
  return kept.map((f) => f.name);
}

// The oldest go until all of them fit in MAX_SESSION_FILES_BYTES.
async function trim(): Promise<void> {
  const files = await all();
  let total = files.reduce((n, f) => n + f.size, 0);
  const gone: SessionFile[] = [];
  for (const f of files) {
    if (total <= MAX_SESSION_FILES_BYTES) break;
    gone.push(f);
    total -= f.size;
  }
  if (gone.length) await run<void>('readwrite', (s) => void gone.forEach((f) => s.delete(keyOf(f.conversationId, f.name))));
}

export async function dropSessionFiles(conversationIds: string[]): Promise<void> {
  const ids = new Set(conversationIds);
  const gone = (await all()).filter((f) => ids.has(f.conversationId));
  if (gone.length) await run<void>('readwrite', (s) => void gone.forEach((f) => s.delete(keyOf(f.conversationId, f.name))));
}

export const clearSessionFiles = () => run<void>('readwrite', (s) => s.clear());
