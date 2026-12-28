// Settings → Auto-inject → Session store → Attach what matches: with your message, and after the last
// result of each of the model's steps, the parts of what now goes as a reference that match what is
// being done, so the model need not call session.search for them. Each source of the query is matched
// on its own (your message; what the model wrote in its step, the end of it; each of its calls'
// arguments) and a part keeps its best match: one long query would dilute every match. Never a part of
// what the request still carries whole, one it already carries (in a session tool's answer or attached
// before and not yet left out: session-store/attach-view), one attached already in this turn, or one of
// a result a later call to the same tool with the same arguments superseded. The parts go as excerpts
// in untrusted blocks, with their heads, and are left out after as many requests as their items. With
// Also match by meaning (session-store/meaning), a part your message is close to in meaning goes too,
// in a block that says so, ranked with the others by their places in both orders (reciprocal rank fusion).
import { autoInjectOn, type AutoInjectKind } from '../context/auto-inject';
import { restoreKept } from '../core/kept-results';
import type { ContextItem } from '../core/messages';
import { text } from '../core/model-texts';
import { markValue, stripMarks } from '../core/origin-marks';
import { sessionPartsOf, sessionPartsSource, type AttachOrigin, type SessionPartPick } from '../core/sources';
import { turnStarts } from '../core/turns';
import type { Message } from '../core/types';
import { indexTexts, scored } from '../search/bm25';
import { fuseRanks } from '../memory/semantic';
import type { QueryTurn } from '../memory/query-meaning';
import { ATTACH_UNSEEN, type Settings } from '../storage/settings-types';
import { sessionAttachOf } from './attach-settings';
import { withoutExpiredParts } from './attach-view';
import { chunksOf, type Chunk } from './chunks';
import { referenceLine, sessionCandidates, type SessionItem } from './items';
import { indexSessionPartsLater, meaningOf, sessionMeaningTarget } from './meaning';
import { itemText } from './read';
import { sessionStoreOf, sessionStoreOn } from './settings';
import { sessionView } from './view';

// Of what the model wrote in its step, the end: what it is about to do.
export const STEP_TEXT_CHARS = 600;

// A part of what the request sends as a reference.
export interface SessionPart {
  key: string; // "s3#2"
  item: SessionItem;
  chunk: Chunk;
  part: number;
  parts: number;
  lines: number; // of the whole
}
export interface SessionPick extends SessionPart {
  match: number; // by words, 0 to 1
  meaning?: number; // how close in meaning, 0 to 1, when matched by meaning too
  byMeaning?: boolean; // its words alone would not attach it
}

const typedIn = (m: Message | undefined) => (m?.parts ?? []).map((p) => (p.type === 'text' && !p.context && !p.from ? p.text : '')).join('\n').trim();
// Where this turn starts (your message: core/turns).
const turnStart = (messages: Message[]) => turnStarts(messages).at(-1) ?? 0;

// A call's arguments as words: their texts and numbers, wherever they are.
function argWords(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (typeof v === 'number') return [String(v)];
  if (Array.isArray(v)) return v.flatMap(argWords);
  return v && typeof v === 'object' ? Object.values(v).flatMap(argWords) : [];
}

// What a step's parts are matched against: your message of this turn, the end of what the model wrote,
// and each of its last calls' arguments.
export function stepQueries(reply: string, messages: Message[]): string[] {
  const calls = messages.findLast((m) => m.role === 'assistant')?.parts.flatMap((p) => (p.type === 'tool_call' ? [argWords(p.args).join(' ')] : [])) ?? [];
  return [typedIn(messages.findLast((m) => m.role === 'user')), reply.slice(-STEP_TEXT_CHARS), ...calls].filter((q) => q.trim());
}

// Whether the request sends the item as its reference (in `view`, as session-store/view makes it).
function sentAsReference(view: Message[], item: SessionItem): boolean {
  const p = view[item.at[0]]?.parts[item.at[1]];
  const line = referenceLine(item);
  return p?.type === 'tool_result' ? p.content.startsWith(line) : p?.type === 'text' && p.text === line;
}

// All the text a request carries, without origin marks.
const carriedText = (view: Message[]) =>
  stripMarks(view.flatMap((m) => m.parts.map((p) => (p.type === 'text' ? p.text : p.type === 'tool_result' ? p.content : ''))).join('\n'));

// The parts attached since your latest message (with it, or after a step), as "s3#2".
function attachedThisTurn(messages: Message[]): Set<string> {
  const sources = messages.slice(turnStart(messages)).flatMap((m) =>
    m.parts.flatMap((p) => (p.type === 'text' ? [p.source] : p.type === 'tool_result' ? (p.attached ?? []).map((a) => a.source) : [])));
  return new Set(sources.flatMap((s) => sessionPartsOf(s)?.parts.map((p) => `${p.id}#${p.part}`) ?? []));
}

// The results a later call to the same tool with the same arguments superseded, by their place.
function superseded(messages: Message[], items: SessionItem[]): Set<SessionItem> {
  const args = new Map(messages.flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_call' ? [[p.id, JSON.stringify(p.args ?? {})] as const] : []))));
  const latest = new Map<string, SessionItem>();
  for (const c of items) if (c.kind === 'result' && c.callId) latest.set(`${c.name}:${args.get(c.callId)}`, c);
  return new Set(items.filter((c) => c.kind === 'result' && c.callId && latest.get(`${c.name}:${args.get(c.callId)}`) !== c));
}

// The parts of the items the next request sends as their references (not those a later identical call
// superseded), and that request's view (what it carries); and, worked out when asked, those of the items
// the request after it will send so (`upcoming`), to embed them before they are needed.
export function referencedParts(messages: Message[], store: { wholeFor: number; minChars: number }, conversationId: string | undefined): { parts: SessionPart[]; view: Message[]; upcoming: () => SessionPart[] } {
  const candidates = sessionCandidates(messages, store.minChars);
  const view = withoutExpiredParts(sessionView(messages, store), store.wholeFor);
  const old = superseded(messages, candidates);
  const partsOf = (item: SessionItem): SessionPart[] => {
    const whole = itemText(item, conversationId);
    const chunks = chunksOf(whole);
    const lines = whole.split('\n').length;
    return chunks.map((chunk, i) => ({ key: `${item.id}#${i + 1}`, item, chunk, part: i + 1, parts: chunks.length, lines }));
  };
  const kept = candidates.filter((c) => c.item && !old.has(c));
  const now = new Set(kept.filter((c) => sentAsReference(view, c)));
  return { parts: [...now].flatMap(partsOf), view, upcoming: () => kept.filter((c) => !now.has(c) && c.sent + 1 >= store.wholeFor).flatMap(partsOf) };
}

// How close in meaning each part is (by key, 0 to 1), and the closeness needed (0 to 1).
export interface PartsMeaning {
  scores: ReadonlyMap<string, number>;
  needed: number;
}

// Of `found` (referencedParts), those that go: at the match needed by words, or close enough in meaning;
// the best first, at most `max`.
export function pickParts(found: { parts: SessionPart[]; view: Message[] }, messages: Message[], attach: { threshold: number; max: number }, queries: string[], meaning?: PartsMeaning): SessionPick[] {
  const { parts, view } = found;
  if (!parts.length || (!queries.length && !meaning)) return [];
  const docs = parts.map((p) => indexTexts(p, [[p.chunk.text, 1]]));
  const words = new Map<SessionPart, number>();
  for (const q of queries) for (const r of scored(q, docs, { unseen: ATTACH_UNSEEN })) words.set(r.item, Math.max(words.get(r.item) ?? 0, r.match));
  const match = (p: SessionPart) => words.get(p) ?? 0;
  const close = (p: SessionPart) => meaning?.scores.get(p.key);
  const before = attachedThisTurn(messages);
  const carried = carriedText(view);
  const byWords = (p: SessionPart) => match(p) * 100 >= attach.threshold;
  const passing = parts.filter((p) => (byWords(p) || (close(p) ?? 0) >= (meaning?.needed ?? Infinity)) && !before.has(p.key) && !carried.includes(stripMarks(p.chunk.body)));
  const inOrder = (a: SessionPart, b: SessionPart) => a.item.n - b.item.n || a.part - b.part;
  let ranked = [...passing].sort((a, b) => match(b) - match(a) || inOrder(a, b));
  if (meaning) {
    const keyed = new Map(passing.map((p) => [p.key, p]));
    const nearest = passing.filter((p) => close(p) !== undefined).sort((a, b) => close(b)! - close(a)! || inOrder(a, b));
    ranked = fuseRanks([ranked.map((p) => p.key), nearest.map((p) => p.key)]).map((k) => keyed.get(k)!);
  }
  return ranked.slice(0, attach.max).map((p) => ({ ...p, match: match(p), ...(close(p) !== undefined && { meaning: close(p) }), ...(!byWords(p) && { byMeaning: true }) }));
}

export function pickSessionParts(
  messages: Message[],
  store: { wholeFor: number; minChars: number },
  attach: { threshold: number; max: number },
  queries: string[],
  conversationId: string | undefined,
  meaning?: PartsMeaning,
): SessionPick[] {
  return pickParts(referencedParts(messages, store, conversationId), messages, attach, queries, meaning);
}

// As session.read heads and wraps a part (session-store/read), so the model reads one way.
const label = (item: SessionItem) => `${item.id} · ${item.what.replace(/\(.*$/s, '').replace(/"/g, "'")}`;
const partText = (p: SessionPick) =>
  text('result.session_part', {
    tool: label(p.item),
    part: `${text('session.chunk_head', { id: p.item.id, what: p.item.what, part: String(p.part), parts: String(p.parts), from: String(p.chunk.from), to: String(p.chunk.to), lines: String(p.lines) })}\n${markValue(p.chunk.text, 'tool')}`,
  });

// The parts go in after the block is written: a value of a text has its untrusted tags neutralized
// (core/texts), and each part is an untrusted block of its own, as session.read gives it.
const PARTS_AT = '@@session-parts@@';
const withParts = (block: string, parts: string) => block.replace(new RegExp(`[\\uE000-\\uE0FF]*${PARTS_AT}[\\uE000-\\uE0FF]*`), () => parts);

// The blocks the picks go in: those their words matched, then (with your message) those matched by meaning.
export function sessionPartsItems(picks: SessionPick[], origin: AttachOrigin): ContextItem[] {
  const block = (id: 'session.step_block' | 'session.message_block' | 'session.meaning_block', these: SessionPick[]): ContextItem[] => {
    if (!these.length) return [];
    const parts: SessionPartPick[] = these.map((p) => ({
      id: p.item.id, part: p.part, parts: p.parts, match: Math.round(p.match * 100),
      ...(p.meaning !== undefined && { meaning: Math.round(p.meaning * 100) }), ...(p.byMeaning && { byMeaning: true }),
    }));
    return [{ kind: 'tool', source: sessionPartsSource(origin, parts), text: withParts(text(id, { parts: PARTS_AT }), these.map(partText).join('\n')) }];
  };
  return [
    ...block(origin === 'step' ? 'session.step_block' : 'session.message_block', picks.filter((p) => !p.byMeaning)),
    ...block('session.meaning_block', picks.filter((p) => p.byMeaning)),
  ];
}

// What goes on its own, with your message (`queries`: what you wrote) or after a step (stepQueries).
// `messages`: the conversation as the next request will be built from (with your message, or with the
// step's results). `meaning`: given when this conversation may go to the embeddings provider (the chat's
// ✨ menu did not leave Match by meaning out): its parts are embedded in the background, and with
// `match` (your message) matched by meaning; `failed` when that could not be asked.
export async function sessionAttachItems(
  origin: AttachOrigin, queries: string[], messages: Message[], settings: Settings, skip: readonly AutoInjectKind[] | undefined, conversationId: string | undefined,
  meaning?: { match: boolean; turn?: QueryTurn },
): Promise<{ items: ContextItem[]; failed?: boolean }> {
  if (!autoInjectOn(settings, 'sessionAuto', skip) || !sessionStoreOn(settings, skip)) return { items: [] };
  await restoreKept(conversationId);
  const store = sessionStoreOf(settings.sessionStore);
  const found = referencedParts(messages, store, conversationId);
  const target = meaning ? sessionMeaningTarget(settings) : undefined;
  let close: { scores?: Map<string, number>; failed?: boolean } = {};
  if (target) {
    const docs = (parts: SessionPart[]) => parts.map((p) => ({ key: p.key, text: p.chunk.text }));
    if (meaning?.match && queries[0] && found.parts.length) close = await meaningOf(target, docs(found.parts), queries[0], meaning.turn);
    const toEmbed = [...found.parts, ...found.upcoming()];
    if (toEmbed.length) indexSessionPartsLater(target, docs(toEmbed), conversationId);
  }
  const picks = pickParts(found, messages, sessionAttachOf(settings.sessionStore), queries, close.scores && target && { scores: close.scores, needed: target.threshold / 100 });
  return { items: sessionPartsItems(picks, origin), ...(close.failed && { failed: true }) };
}
