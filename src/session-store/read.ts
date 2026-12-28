// What the session tools give of the items (session-store/items): an item's whole text (the rest of one
// cut for length from where core/kept-results keeps it, by the id its note gives), read by parts,
// searched (BM25, search/bm25) and counted. Their answers go as the tool's, marked as tool data.
import { keptText } from '../core/kept-results';
import { text } from '../core/model-texts';
import { markValue, stripMarks } from '../core/origin-marks';
import type { Message } from '../core/types';
import { fuseRanks } from '../memory/semantic';
import { indexTexts, scored } from '../search/bm25';
import { chunksOf, countIn, type Chunk } from './chunks';
import { sessionCandidates, type SessionItem } from './items';
import { RESULT_CLOSE, RESULT_OPEN, summarizedTurns, withoutResultMarks, type SummarizedTurn } from './turns';
import { readMoreCut } from './view';

export const SEARCH_SHOWN = 6;

// Its text whole: what the conversation holds, or the kept whole of what was cut; when that is no
// longer kept, up to the cut, saying so.
export function itemText(item: Readable, conversationId: string | undefined): string {
  if (item.kind === 'turn') return item.own;
  const cut = readMoreCut(item.own);
  if (!cut) return stripMarks(item.own);
  const kept = keptText(conversationId, cut.kept);
  if (kept) return stripMarks(kept.text);
  return stripMarks(item.own.slice(0, cut.at)) + text('result.session_rest_gone', { shown: cut.shown, total: cut.total });
}

// What the session tools read: an item, or a turn a summary replaced.
export type Readable = SessionItem | SummarizedTurn;
type Found = { ok: true; item: Readable } | { ok: false; error: string };
// Everything the session tools read: the items, then the turns a summary replaced. `cut`: also what is
// no item but was cut for length (the skill being followed, a session tool's own answer), whose note
// gives its reference to read on by (session-store/view): read by that reference, never searched.
export function readable(messages: Message[], minChars: number, { cut = false }: { cut?: boolean } = {}): Readable[] {
  const all = sessionCandidates(messages, minChars); // the history walked once
  return [...all.filter((c) => c.item || (cut && !!readMoreCut(c.own))), ...summarizedTurns(messages, minChars, all)];
}

// The one of `all` (readable) that `id` names: an item by its id or number, a turn by its id.
export function findItem(all: readonly Readable[], id: string): Found {
  const wanted = id.trim().toLowerCase();
  const item = all.find((i) => i.id === wanted || (i.kind !== 'turn' && String(i.n) === wanted));
  if (item) return { ok: true, item };
  const items = all.filter((i) => i.kind !== 'turn').map((i) => i.id);
  const turns = all.filter((i) => i.kind === 'turn').length;
  const ids = [items.join(', '), turns > 1 ? `t1 to t${turns}` : turns ? 't1' : ''].filter(Boolean).join(', ');
  return { ok: false, error: text('result.session_unknown', { id, ids: ids || 'none' }) };
}

// In the block's attribute: the reference and the tool (or file), without the call's arguments and their quotes.
const label = (item: Readable) => `${item.id} · ${item.what.replace(/\(.*$/s, '').replace(/"/g, "'")}`;
const wrap = (item: Readable, part: string) => text('result.session_part', { tool: label(item), part });
const turnHead = (item: Readable) => `[${item.id} · ${item.what}]\n`;
// A turn goes as it is: what you and the model said is the conversation's own, not a tool's data to
// doubt; each short result in it goes in an untrusted block of its own, as it came (turns.ts). `inside`:
// the text starts inside a result, one cut across parts.
const RESULT_SPAN = new RegExp(`${RESULT_OPEN}([^${RESULT_OPEN}${RESULT_CLOSE}]*)${RESULT_CLOSE}`);
function turnOut(item: Readable, s: string, inside = false): string {
  let t = inside ? RESULT_OPEN + s : s;
  if (t.lastIndexOf(RESULT_OPEN) > t.lastIndexOf(RESULT_CLOSE)) t += RESULT_CLOSE;
  return t
    .split(RESULT_SPAN)
    .map((seg, i) => (i % 2 ? `\n${wrap(item, markValue(seg, 'tool'))}\n` : markValue(seg, 'tool')))
    .join('');
}
// Of each part of a turn, whether it starts inside a result.
function startInside(chunks: Chunk[]): boolean[] {
  let inside = false;
  return chunks.map((c) => {
    const was = inside;
    const open = c.body.lastIndexOf(RESULT_OPEN);
    const close = c.body.lastIndexOf(RESULT_CLOSE);
    if (open !== close) inside = open > close;
    return was;
  });
}
const shownText = (item: Readable, s: string, inside = false) => (item.kind === 'turn' ? turnOut(item, s, inside) : markValue(s, 'tool'));
const head = (item: Readable, part: string, parts: number, from: number, to: number, lines: number) =>
  text('session.chunk_head', { id: item.id, what: item.what, part, parts: String(parts), from: String(from), to: String(to), lines: String(lines) });

// session.read: whole when it fits `max` and no part is asked for; else parts `part` to `to`, as many as fit.
export function readItem(item: Readable, whole: string, max: number, part?: number, to?: number): string {
  if (part === undefined && to === undefined && whole.length <= max) return item.kind === 'turn' ? turnHead(item) + turnOut(item, whole) : wrap(item, markValue(whole, 'tool'));
  const chunks = chunksOf(whole);
  const parts = chunks.length;
  const from = Math.round(part ?? 1);
  if (from < 1 || from > parts) throw new Error(`${item.id} has ${parts} part${parts === 1 ? '' : 's'}: ask for part 1 to ${parts}.`);
  const last = Math.min(parts, Math.max(from, Math.round(to ?? parts)));
  const shown: Chunk[] = [];
  let length = 0;
  for (let i = from; i <= last; i++) {
    const c = chunks[i - 1]!;
    if (shown.length && length + c.body.length + 1 > max) break;
    shown.push(c);
    length += c.body.length + 1;
  }
  const end = from + shown.length - 1;
  const lines = whole.split('\n').length;
  const shownBody = shownText(
    item,
    shown.map((c) => c.body).join('\n'),
    item.kind === 'turn' && startInside(chunks)[from - 1]!,
  );
  const body = `${head(item, end > from ? `${from}–${end}` : String(from), parts, shown[0]!.from, shown.at(-1)!.to, lines)}\n${shownBody}`;
  const more = end < last ? text('result.session_more_parts', { from: String(end + 1), to: String(last), parts: String(parts), id: item.id }) : '';
  return item.kind === 'turn' ? body + more : wrap(item, body + more);
}

// With meaning (session-store/meaning), the first of each order are fused by their places.
export const FUSED_FROM_EACH = 30;

// session.search: the parts of the items (or of one) that match best, with their heads, and how many more.
// `close`: the parts close enough in meaning ("s3#2" to 0–1), found by meaning too.
export function searchItems(items: { item: Readable; whole: string }[], query: string, close?: ReadonlyMap<string, number>): string {
  const docs = items.flatMap(({ item, whole }) => {
    const chunks = chunksOf(whole);
    const lines = whole.split('\n').length;
    const inside = item.kind === 'turn' ? startInside(chunks) : [];
    return chunks.map((c, i) => indexTexts({ item, chunk: c, part: i + 1, parts: chunks.length, lines, inside: !!inside[i] }, [[withoutResultMarks(c.text), 1]]));
  });
  const byWords = scored(query, docs).sort((a, b) => b.score - a.score).map((r) => r.item);
  const found = close?.size ? fused(docs.map((d) => d.item), byWords, close) : byWords;
  if (!found.length) return text('result.session_search_none', { query });
  const shown = found.slice(0, SEARCH_SHOWN).map((d) => {
    const hit = `${head(d.item, String(d.part), d.parts, d.chunk.from, d.chunk.to, d.lines)}\n${shownText(d.item, d.chunk.text, d.inside)}`;
    return d.item.kind === 'turn' ? hit : wrap(d.item, hit);
  });
  const more = found.length - shown.length;
  return [...shown, ...(more > 0 ? [text('result.session_search_more', { count: String(more) })] : [])].join('\n');
}

// The first of the words' order and of the meaning's, fused (reciprocal rank fusion), then the rest the words found.
function fused<D extends { item: Readable; part: number }>(all: D[], byWords: D[], close: ReadonlyMap<string, number>): D[] {
  const key = (d: D) => `${d.item.id}#${d.part}`;
  const keyed = new Map(all.map((d) => [key(d), d]));
  const nearest = all.filter((d) => close.has(key(d))).sort((a, b) => close.get(key(b))! - close.get(key(a))!);
  const first = fuseRanks([byWords.slice(0, FUSED_FROM_EACH).map(key), nearest.slice(0, FUSED_FROM_EACH).map(key)]);
  const taken = new Set(first);
  return [...first.map((k) => keyed.get(k)!), ...byWords.filter((d) => !taken.has(key(d)))];
}

// session.count: as countIn, said as JSON.
export function countItem(item: Readable, whole: string, contains: string[]): string {
  const counted = countIn(withoutResultMarks(whole), contains);
  return wrap(item, markValue(JSON.stringify({ id: item.id, unit: counted.unit, total: counted.total, matches: counted.matches, sample: counted.sample }, null, 2), 'tool'));
}
