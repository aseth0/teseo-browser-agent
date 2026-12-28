// A saved conversation as the model reads it (history.read, # mentions, auto-attach and history.search):
// the way the session reads itself. Its turns are `t<n>` (core/turns, as session-store/turns numbers the
// turns a summary replaced) and what it was given from outside the model, each tool result and each file
// you attached, is `s<n>` (session-store/items, numbered the same as when it was the session). Every one
// goes by its reference, however short: no page content of another conversation goes in a turn, it is
// read on its own (history.read's `ref`, which the user confirms). Nothing is stored: all of it is found
// by walking the history, as every build can.
import { turnStarts } from '../core/turns';
import { markValue, stripMarks, text } from '../core/model-texts';
import { MENTION_SOURCE, PAGE_SOURCE, TEMPLATE_SOURCE, urlOf } from '../core/sources';
import type { Message } from '../core/types';
import { sessionCandidates, placeKey, type SessionItem } from '../session-store/items';
import { callLine, withoutResultMarks } from '../session-store/turns';
import { readMoreCut } from '../session-store/view';
import { numberText } from '../core/util';

// A value in a block's attribute: its double quotes as single ones, so it cannot end the attribute.
export const attr = (s: string) => s.replace(/"/g, "'");

// What was written, marked as coming from a saved conversation (its old marks out).
export const clean = (s: string) => markValue(withoutResultMarks(stripMarks(s)).trim(), 'history');

export interface SavedTurns {
  starts: number[]; // the message each turn starts at; the first at 0, with anything before your first message
  refs: SessionItem[]; // every result and attached file (s<n>, as the session numbered them), then the page content (p<n>)
  byPlace: ReadonlyMap<string, SessionItem>; // by placeKey
  byCall: ReadonlyMap<string, SessionItem>; // a result by its call's id
}

export function savedTurns(history: Message[]): SavedTurns {
  const starts = turnStarts(history);
  if (history.length && starts[0] !== 0) {
    if (starts.length) starts[0] = 0;
    else starts.push(0);
  }
  const refs = [...sessionCandidates(history, 0), ...pageRefs(history)];
  return {
    starts,
    refs,
    byPlace: new Map(refs.map((r) => [placeKey(r.at), r])),
    byCall: new Map(refs.flatMap((r) => (r.callId ? [[r.callId, r] as const] : []))),
  };
}

// The page content attached to a message (the page, a site template's output or a site mention), which
// the session never numbered: `p<n>`, its own count, so the session's `s<n>` stay as they were.
function pageWhat(source: string | undefined, body: string): string | undefined {
  if (source === PAGE_SOURCE) {
    const url = urlOf(body);
    return url ? `page content of ${url}` : 'page content';
  }
  if (source?.startsWith(TEMPLATE_SOURCE)) return `the output of the site template ${source.slice(TEMPLATE_SOURCE.length)}`;
  if (source?.startsWith(MENTION_SOURCE)) return `the site mention ::${source.slice(MENTION_SOURCE.length)}`;
  return undefined;
}
function pageRefs(history: Message[]): SessionItem[] {
  const out: SessionItem[] = [];
  history.forEach((m, i) =>
    m.parts.forEach((p, j) => {
      const what = p.type === 'text' && p.context === 'page' ? pageWhat(p.source, p.text) : undefined;
      if (p.type !== 'text' || !what) return;
      const n = out.length + 1;
      out.push({ id: `p${n}`, n, at: [i, j], kind: 'file', source: p.source, what, own: p.text, after: '', sent: 0, item: true });
    }),
  );
  return out;
}

// The turn (from 1) the message at `i` is in.
export const turnAt = (t: SavedTurns, i: number) => Math.max(1, t.starts.filter((s) => s <= i).length);

// How a reference names what it is: the tool, without its arguments (they are on its call's line), or the file.
export const refWhat = (r: SessionItem) => (r.kind === 'result' ? r.what.replace(/\(.*$/s, '') : r.what);
// What the saved conversation holds of it: a result cut for length up to its cut, without the cut's
// note (its id names a rest kept only for the session it came in).
export const refOwn = (r: SessionItem) => {
  const cut = readMoreCut(r.own);
  return cut ? r.own.slice(0, cut.at) : r.own;
};
export const refChars = (r: SessionItem) => numberText(stripMarks(refOwn(r)).length);

// A reference's text whole: what the saved conversation holds. Cut for length, its rest was kept only
// for the session it came in (core/kept-results), so it ends at the cut, saying so.
export function refText(r: SessionItem): string {
  const cut = readMoreCut(r.own);
  if (!cut) return stripMarks(r.own);
  return stripMarks(r.own.slice(0, cut.at)) + text('history.rest_not_kept', { shown: cut.shown, total: cut.total });
}

// The reference `id` names ("s7" or 7, "p2").
export const findRef = (t: SavedTurns, id: string) => {
  const wanted = id.trim().toLowerCase();
  return t.refs.find((r) => r.id === wanted || (r.id.startsWith('s') && String(r.n) === wanted));
};

// One turn as it reads: what you and the model said, the calls it made and, of each result or attached
// file, its reference.
function turnLines(history: Message[], t: SavedTurns, k: number): string[] {
  const lines: string[] = [];
  const end = t.starts[k] ?? history.length;
  for (let i = t.starts[k - 1]!; i < end; i++) {
    const m = history[i]!;
    m.parts.forEach((p, j) => {
      const r = t.byPlace.get(placeKey([i, j]));
      if (p.type === 'tool_call') {
        if (!p.dismissed) lines.push(clean(callLine(p.name, p.args)));
      } else if (p.type === 'tool_result') {
        if (r) lines.push(text('history.line_result', { id: r.id, chars: refChars(r) }));
      } else if (p.type === 'text' && r) {
        lines.push(text('history.line_attached', { id: r.id, what: refWhat(r), chars: refChars(r) }));
      } else if (p.type === 'text' && !p.context && p.text.trim()) {
        lines.push(text(m.role === 'user' ? 'history.line_user' : 'history.line_assistant', { text: clean(p.text) }));
      }
    });
  }
  return lines;
}

// Turns `from` to `to` (from 1), each after its head.
export function turnsText(history: Message[], t: SavedTurns, from = 1, to = t.starts.length): string {
  const out: string[] = [];
  for (let k = from; k <= to; k++) out.push(text('history.turn_head', { turn: `t${k}`, turns: String(t.starts.length) }), ...turnLines(history, t, k));
  return out.join('\n');
}

// A turn as history.read's `turn` and `to` give it ("t4" or 4), checked against how many there are.
export function turnArg(value: unknown, turns: number): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (!turns) throw new Error('That conversation has no turns.');
  const n = Number(String(value).trim().replace(/^t/i, ''));
  if (!Number.isInteger(n) || n < 1 || n > turns) throw new Error(`That conversation has ${turns} turn${turns === 1 ? '' : 's'}: ask for ${turns > 1 ? `t1 to t${turns}` : 't1'}.`);
  return n;
}
