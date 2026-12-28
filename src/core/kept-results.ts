// What was cut of a tool result or an attached file, kept whole for tools.read_more by the id its cut
// note gives: the last KEPT_PER_CONVERSATION of each of the last KEPT_CONVERSATIONS conversations, in
// the background's memory, and where the background keeps them besides (KeptStore: the browser's
// session storage, background/kept-store), from where a service worker that started again reads them.
import { clip, type Clipped } from './clip';
import { limit, type LimitId } from './limits';
import { markValue, stripMarks } from './origin-marks';
import { pastEnd, withReadMore } from './truncate';

export const KEPT_PER_CONVERSATION = 200; // every reference of the session store (session-store/) must stay readable
export const KEPT_CONVERSATIONS = 10;

// A text kept whole: what it came from (a tool's dotted name, an attached file's source), the limit it
// was cut at, and where its next part starts. `breaks`: where its parts may end, when in the second
// half of one (the starts of a PDF's pages, core/pdf-pages).
export interface KeptText {
  id: string;
  text: string;
  source: string;
  limit: LimitId;
  next: number;
  breaks?: number[];
}

const kept = new Map<string, Map<string, KeptText>>(); // by conversation ('' for a run without one), oldest first

// Where a conversation's kept texts go besides this memory, to outlive it: saved whole each time they
// change, dropped once the conversation is no longer among the latest, loaded when this memory has none.
export interface KeptStore {
  save(conversationId: string, entries: KeptText[]): void;
  drop(conversationId: string): void;
  load(conversationId: string): Promise<KeptText[]>;
}
let store: KeptStore | undefined;
export const setKeptStore = (to: KeptStore | undefined) => {
  store = to;
};

const keptId = () => crypto.randomUUID().slice(0, 8);

export function keep(conversationId: string | undefined, entry: KeptText): void {
  const key = conversationId ?? '';
  const own = kept.get(key) ?? new Map<string, KeptText>();
  kept.delete(key); // the latest conversation goes last
  kept.set(key, own);
  own.set(entry.id, entry);
  while (own.size > KEPT_PER_CONVERSATION) own.delete(own.keys().next().value!);
  while (kept.size > KEPT_CONVERSATIONS) {
    const oldest = kept.keys().next().value!;
    kept.delete(oldest);
    if (oldest) store?.drop(oldest);
  }
  if (key) store?.save(key, [...own.values()]);
}

// A conversation's kept texts from the store, when this memory has none of it (the service worker
// started again); a run without a conversation has none there.
export async function restoreKept(conversationId: string | undefined): Promise<void> {
  if (!conversationId || !store || kept.has(conversationId)) return;
  const entries = await store.load(conversationId);
  if (!entries.length || kept.has(conversationId)) return;
  kept.set(conversationId, new Map(entries.map((e) => [e.id, e])));
}

export const keptText = (conversationId: string | undefined, id: string) => kept.get(conversationId ?? '')?.get(id);

// `s` from `from`, at most `max`: cut at the last of its `breaks` in the second half of the part, if any.
function clipAt(s: string, max: number, from: number, breaks: number[] | undefined): Clipped {
  const c = clip(s, max, from);
  if (!c.truncated || !breaks) return c;
  const start = c.end! - c.text.length;
  const at = breaks.findLast((b) => b <= c.end! && b - start >= max / 2);
  return at === undefined ? c : { ...c, text: s.slice(start, at), end: at };
}

// `s` cut at the limit, with the note tools.read_more reads on by; when cut, the text to keep.
export function cutForReadMore(s: string, limitId: LimitId, source: string, { max = limit(limitId), breaks }: { max?: number; breaks?: number[] } = {}): { text: string; kept?: KeptText } {
  const c = clipAt(s, max, 0, breaks);
  if (!c.truncated) return { text: s };
  const id = keptId();
  return { text: withReadMore(c, limitId, id), kept: { id, text: s, source, limit: limitId, next: c.end!, ...(breaks && { breaks }) } };
}

// The same, kept for the conversation: a tool's result (core/tool-exec, custom tools' answers).
export function cutAndKeep(s: string, limitId: LimitId, { conversationId, source, max }: { conversationId?: string; source: string; max?: number }): string {
  const cut = cutForReadMore(s, limitId, source, { max });
  if (cut.kept) keep(conversationId, cut.kept);
  return cut.text;
}

// The part of a kept text from `from` (none: where the last part read ended), at most `max`, cut
// again with its note; undefined when it is no longer kept. Past the end: an error, with its length.
// The part goes as the tool's, without the marks it had: it may start inside one.
export function readKept(conversationId: string | undefined, id: string, max: number, from?: number): { part: string; source: string } | undefined {
  const entry = keptText(conversationId, id);
  if (!entry) return undefined;
  const start = from ?? entry.next;
  if (start >= entry.text.length) throw new Error(pastEnd(start, entry.text.length));
  const c = clipAt(entry.text, max, start, entry.breaks);
  entry.next = c.end ?? entry.text.length;
  if (conversationId) store?.save(conversationId, [...kept.get(conversationId)!.values()]); // where it reads on from
  return { part: withReadMore({ ...c, text: markValue(stripMarks(c.text), 'tool') }, entry.limit, id), source: entry.source };
}

// Where a kept text has `find` (in any case), for tools.read_more: each place with the character it is
// at and what is around it (AROUND characters on each side, to the line's ends when nearer), the first
// FOUND_SHOWN of them and how many more there are; undefined when it is no longer kept. A place within
// the last one shown is part of it. As readKept's part, without the marks it had.
export const FOUND_SHOWN = 20;
const AROUND = 150;
export function findKept(conversationId: string | undefined, id: string, find: string): { places: { at: number; text: string }[]; more: number; source: string } | undefined {
  const entry = keptText(conversationId, id);
  if (!entry) return undefined;
  const whole = stripMarks(entry.text);
  const low = whole.toLowerCase();
  const wanted = find.toLowerCase();
  const places: { at: number; text: string }[] = [];
  let more = 0;
  let shownTo = 0;
  for (let at = low.indexOf(wanted); wanted && at !== -1; at = low.indexOf(wanted, at + wanted.length)) {
    if (at < shownTo) continue;
    if (places.length === FOUND_SHOWN) {
      more++;
      continue;
    }
    const lineStart = whole.lastIndexOf('\n', at) + 1;
    const lineEnd = whole.indexOf('\n', at);
    const start = Math.max(lineStart, at - AROUND);
    shownTo = Math.min(lineEnd === -1 ? whole.length : lineEnd, at + wanted.length + AROUND);
    places.push({ at, text: `${start > lineStart ? '…' : ''}${whole.slice(start, shownTo)}${shownTo < (lineEnd === -1 ? whole.length : lineEnd) ? '…' : ''}` });
  }
  return { places, more, source: entry.source };
}

// For the tests: nothing kept.
export const clearKept = () => kept.clear();
