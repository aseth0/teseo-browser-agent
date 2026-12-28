// A saved conversation as auto-attach sends it by default (Settings → History → Auto-attach → Attach as):
// a card with its title, id, date and the few pieces of it your message matches, each cut around what
// matches and named by its turn and, a result or a file, by its reference (history/turns), as
// history.read takes them, instead of the conversation from its start. history.search's snippet is its
// best piece, the same way.
// The pieces are matched by words (search/bm25, how rare a word is within the conversation), and
// with Also match by meaning by how close they are too (history/card-meaning).
import { fuseRanks } from '../memory/semantic';
import { markValue, stripMarks, text } from '../core/model-texts';
import { collapseSpaces, isoDate } from '../core/util';
import { indexTexts, matchSpans, scored } from '../search/bm25';
import { chunksOf } from '../session-store/chunks';
import { callWhat, placeKey } from '../session-store/items';
import type { Conversation } from './store';
import { attr, clean, refChars, refOwn, refWhat, savedTurns, turnAt, type SavedTurns } from './turns';

export const CARD_MESSAGES = 3; // matching pieces a card shows, at most (besides the calls of its results)
export const EXCERPT_CHARS = 280; // of each, around what matches
const LEAD_CHARS = 40; // before the first match in an excerpt
export const SEARCH_REF_CHARS = 140; // of a result or a file in a search: the words around what matches
export const SHORT_ID = 8; // a conversation's id as history.search lists it and history.read takes it
export const shortId = (id: string) => id.slice(0, SHORT_ID);

// How much a piece counts by what it is: your questions and the answers alike (an answer is often
// what is worth recalling), a call, a tool's result or a file far less, as history/rank weighs them.
const WEIGHTS = { user: 1, assistant: 1, call: 0.3, ref: 0.3 } as const;
const NEAR_BEST = 1 / 3; // a piece goes when it matches at least this much of the best one

// A piece the card may show: what you or the model said (or a part of a long one), a call, or a
// result or a file (`ref`, its reference).
export interface CardUnit {
  key: string; // "7:2:1": message, part, piece
  turn: number;
  who: 'user' | 'assistant' | 'call' | 'ref';
  ref?: string; // "s7"
  callId?: string; // a call's, or a result's call
  text: string;
}

export function cardUnits(conv: Pick<Conversation, 'history'>, t: SavedTurns = savedTurns(conv.history)): { units: CardUnit[]; turns: number } {
  const units: CardUnit[] = [];
  conv.history.forEach((m, i) => {
    const turn = turnAt(t, i);
    m.parts.forEach((p, j) => {
      if (p.type === 'tool_call') {
        if (!p.dismissed) units.push({ key: `${i}:${j}:0`, turn, who: 'call', callId: p.id, text: callWhat(p.name, p.args) });
        return;
      }
      const r = t.byPlace.get(placeKey([i, j]));
      let unit: Omit<CardUnit, 'key' | 'text'> | undefined;
      let body = '';
      if (r) {
        body = refOwn(r);
        unit = { turn, who: 'ref', ref: r.id, ...(r.callId && { callId: r.callId }) };
      } else if (p.type === 'text' && !p.context) {
        body = p.text;
        unit = { turn, who: m.role === 'user' ? 'user' : 'assistant' };
      }
      const plain = stripMarks(body).trim();
      if (!unit || !plain) return;
      chunksOf(plain).forEach((c, k) => units.push({ ...unit, key: `${i}:${j}:${k}`, text: c.text }));
    });
  });
  return { units, turns: t.starts.length };
}

// How close in meaning each unit is (by key, 0 to 1), and the closeness needed (0 to 1).
export interface UnitsMeaning {
  scores: ReadonlyMap<string, number>;
  needed: number;
}

const inOrder = (units: CardUnit[], some: CardUnit[]) => {
  const order = new Map(units.map((u, i) => [u.key, i]));
  return some.sort((a, b) => order.get(a.key)! - order.get(b.key)!);
};

// The units the card shows: those your message matches best by words (at least a third as well
// as the best, one per part of a message), and with `meaning` those close enough in meaning, ranked by their
// places in both orders; at most CARD_MESSAGES, in the conversation's order. None matching: the first
// of your messages, for what the conversation was about.
export function pickUnits(units: CardUnit[], query: string, meaning?: UnitsMeaning, most = CARD_MESSAGES): CardUnit[] {
  if (!units.length) return [];
  const docs = units.map((u) => indexTexts(u, [[u.text, 1]]));
  const words = new Map(scored(query, docs).map((r) => [r.item.key, r.score * WEIGHTS[r.item.who]]));
  const best = Math.max(0, ...words.values());
  const byWords = units.filter((u) => (words.get(u.key) ?? 0) > 0 && words.get(u.key)! >= best * NEAR_BEST).sort((a, b) => words.get(b.key)! - words.get(a.key)!);
  let ranked = byWords;
  if (meaning) {
    const close = units.filter((u) => (meaning.scores.get(u.key) ?? -1) >= meaning.needed).sort((a, b) => meaning.scores.get(b.key)! - meaning.scores.get(a.key)!);
    const keyed = new Map(units.map((u) => [u.key, u]));
    ranked = fuseRanks([byWords.map((u) => u.key), close.map((u) => u.key)]).map((k) => keyed.get(k)!);
  }
  const part = (u: CardUnit) => u.key.split(':').slice(0, 2).join(':');
  const seen = new Set<string>();
  const picked = ranked.filter((u) => !seen.has(part(u)) && seen.add(part(u))).slice(0, most);
  if (!picked.length) {
    const first = units.find((u) => u.who === 'user') ?? units[0]!;
    return [first];
  }
  return inOrder(units, picked);
}

// The units picked, each result after its call (the call's line says what it was asked for).
export function withCalls(units: CardUnit[], picked: CardUnit[]): CardUnit[] {
  const keys = new Set(picked.map((u) => u.key));
  const calls: CardUnit[] = [];
  for (const u of picked) {
    const call = u.who === 'ref' && u.callId ? units.find((c) => c.who === 'call' && c.callId === u.callId) : undefined;
    if (call && !keys.has(call.key)) {
      keys.add(call.key);
      calls.push(call);
    }
  }
  return calls.length ? inOrder(units, [...picked, ...calls]) : picked;
}

// About `size` characters of a text around where the query matches most, cut at words, "…" where cut.
export function excerptOf(body: string, query: string, size = EXCERPT_CHARS): string {
  const flat = collapseSpaces(body);
  if (flat.length <= size) return flat;
  const spans = matchSpans(flat, query);
  let start = 0;
  let most = 0;
  for (const s of spans) {
    const from = Math.max(0, s.start - LEAD_CHARS);
    const inside = spans.filter((o) => o.start >= from && o.end <= from + size).length;
    if (inside > most) [most, start] = [inside, from];
  }
  start = Math.min(start, flat.length - size);
  let end = start + size;
  if (start > 0) {
    const space = flat.indexOf(' ', start);
    if (space >= 0 && space - start < 20) start = space + 1;
  }
  if (end < flat.length) {
    const space = flat.lastIndexOf(' ', end);
    if (space > start && end - space < 20) end = space;
  }
  return `${start > 0 ? '…' : ''}${flat.slice(start, end).trim()}${end < flat.length ? '…' : ''}`;
}

// One piece's line, as the card and history.search give it; in a search (`search`), a result or a file
// by its reference and the few words around what matches, enough to tell whether it is worth reading:
// the rest of its text is read with history.read's ref, which the user confirms.
export function cardLine(u: CardUnit, t: SavedTurns, query: string, search = false): string {
  const turn = `t${u.turn}`;
  if (u.who === 'call') return text('history.card_line_call', { turn, call: clean(u.text) });
  const r = u.ref ? t.refs.find((x) => x.id === u.ref) : undefined;
  if (r && search) return text('history.search_line_ref', { turn, id: r.id, what: refWhat(r), chars: refChars(r), excerpt: markValue(excerptOf(u.text, query, SEARCH_REF_CHARS), 'history') });
  const excerpt = markValue(excerptOf(u.text, query), 'history');
  if (r) return text('history.card_line_ref', { turn, id: r.id, what: refWhat(r), chars: refChars(r), excerpt });
  return text(u.who === 'user' ? 'history.card_line_user' : 'history.card_line_assistant', { turn, excerpt });
}

// The card: the note, the conversation's block with its matching pieces, and how to read on (by the
// first turn and reference it shows, else the conversation's first reference, or by turns only); not
// that last line when `readsOn` is false: history.read is not offered, so nothing could read on.
// `parts`: its turns and units, when the caller has them already (history/auto).
export function cardText(conv: Conversation, query: string, pct: number, meaning?: UnitsMeaning, parts?: { t: SavedTurns; units: CardUnit[] }, readsOn = true): string {
  const t = parts?.t ?? savedTurns(conv.history);
  const units = parts?.units ?? cardUnits(conv, t).units;
  const turns = t.starts.length;
  const shown = withCalls(units, pickUnits(units, query, meaning));
  const id = shortId(conv.id);
  const transcript = shown.map((u) => cardLine(u, t, query)).join('\n');
  const block = text('result.history_read', { id, title: attr(conv.title), date: isoDate(conv.createdAt), site: attr(conv.site ?? ''), turns: String(turns), transcript });
  const turn = `t${shown[0]?.turn ?? 1}`;
  const ref = shown.find((u) => u.ref)?.ref ?? t.refs[0]?.id;
  const more = ref ? text('history.card_more', { id, turn, ref }) : text('history.card_more_turns', { id, turn });
  return `${text('history.auto_card_note', { score: String(pct) })}\n${block}${readsOn ? `\n${more}` : ''}`;
}

// A conversation's best piece for a query, as history.search's snippet: its line (a result or a file
// by its reference and the words around what matches), and how many turns it has.
export function bestLine(conv: Pick<Conversation, 'history'>, query: string): { line: string; turns: number } {
  const t = savedTurns(conv.history);
  const { units } = cardUnits(conv, t);
  const [u] = pickUnits(units, query, undefined, 1);
  return { line: u ? cardLine(u, t, query, true) : '', turns: t.starts.length };
}
