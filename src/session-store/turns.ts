// What a summary leaves reachable (Settings → Compaction, with the session store on): the turns it
// replaced, each as `t<n>` (n the turn's number in the conversation, so it never moves), read and
// searched by the session tools as an item is; and, after the summary, the references that stay behind
// it and that the turns are kept (summaryIndex). Found by walking the history, never stored apart.
import { SUMMARY_INDEX_SOURCE } from '../core/sources';
import { keptFrom, turnStarts } from '../core/turns';
import { text } from '../core/model-texts';
import { stripMarks } from '../core/origin-marks';
import type { Message } from '../core/types';
import { callWhat, placeKey, sessionCandidates, type SessionItem } from './items';
import { numberText } from '../core/util';

export const INDEX_MAX = 30; // references listed after a summary: the latest ones

// Where the latest summary ends: everything before it is what the model no longer gets.
const summaryAt = (messages: Message[]) => {
  const at = messages.findLastIndex((m) => !!m.compaction?.summary);
  return at < 0 ? at : keptFrom(messages[at]!, at);
};

// Where a short result's text starts and ends in a turn: session-store/read puts it in an untrusted
// block of its own wherever the turn is read or found, as the result was when it came. Never in a
// conversation's text (dropped from it), so a page cannot open or close one.
export const RESULT_OPEN = '\uE016';
export const RESULT_CLOSE = '\uE017';
const RESULT_MARKS = /[\uE016\uE017]/g;
export const withoutResultMarks = (s: string) => s.replace(RESULT_MARKS, '');
// Any line break: a result goes on one line, so no line of it can pass for one of the turn's ("User: …").
const BREAKS = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/g;
// A short result as the turn shows it: without the block it went in, on one line, between its marks.
const asResult = (s: string) =>
  RESULT_OPEN +
  withoutResultMarks(stripMarks(s))
    .replace(/^<untrusted_tool_result[^>]*>\n?/, '')
    .replace(/\n?<\/untrusted_tool_result>\s*$/, '')
    .replace(BREAKS, ' ⏎ ') +
  RESULT_CLOSE;

// A call as a turn reads it: its arguments cut short. Also how a saved conversation's turns read their
// calls (history/turns).
export const callLine = (name: string, args: unknown): string => `Assistant: (called ${callWhat(name, args)})`;

// A turn as it reads: what you and the model said, the calls it made and, of each result or attached
// file, that it is kept when it is an item (its reference is in the list after the summary, by its call;
// naming it here sets the model to checking what was said against it), else the result itself, being
// short, between its marks.
function turnText(messages: Message[], from: number, to: number, candidates: ReadonlyMap<string, SessionItem>): string {
  const lines: string[] = [];
  for (let i = from; i < to; i++) {
    const m = messages[i]!;
    const who = m.role === 'user' ? 'User' : 'Assistant';
    m.parts.forEach((p, j) => {
      const c = candidates.get(placeKey([i, j]));
      if (p.type === 'tool_call') {
        if (p.dismissed) return;
        lines.push(callLine(p.name, p.args));
      } else if (p.type === 'tool_result') {
        const size = stripMarks(c?.own ?? p.content).length;
        lines.push(c?.item ? `(its result: ${numberText(size)} characters, kept as a reference)` : `(its result:${asResult(c?.own ?? p.content)})`);
      } else if (p.type === 'text' && c) {
        if (c.item) lines.push(`(attached: ${c.id} · ${c.what} · ${numberText(stripMarks(p.text).length)} characters)`);
      } else if (p.type === 'text' && !p.context) {
        const said = withoutResultMarks(stripMarks(p.text)).trim();
        if (said) lines.push(`${who}: ${said}`);
      }
    });
  }
  return lines.join('\n');
}

// The turns the latest summary replaced, as items the session tools read: `t1`…, in order.
// A turn a summary replaced, read by the session tools as an item is.
export interface SummarizedTurn {
  id: string; // "t2"
  n: number;
  kind: 'turn';
  what: string;
  own: string; // the turn as it reads (turnText)
}

// `all`: the conversation's candidates (sessionCandidates), when the caller has them already.
export function summarizedTurns(messages: Message[], minChars: number, all = sessionCandidates(messages, minChars)): SummarizedTurn[] {
  const at = summaryAt(messages);
  if (at <= 0) return [];
  const starts = turnStarts(messages, at);
  if (!starts.length) return [];
  const candidates = new Map(all.map((c) => [placeKey(c.at), c]));
  return starts.map((from, k) => {
    const n = k + 1;
    return { id: `t${n}`, n, kind: 'turn', what: text('session.turn_what', { n: String(n) }), own: turnText(messages, from, starts[k + 1] ?? at, candidates) };
  });
}

// What goes after the summary, on the message it is on: the references behind it, one per line (the
// latest INDEX_MAX), and that the turns are kept. A function of the history before the summary alone,
// so it is the same on every request. None without a summary.
export function summaryIndex(messages: Message[], minChars: number): string | undefined {
  const at = summaryAt(messages);
  if (at <= 0) return undefined;
  const turns = turnStarts(messages, at).length;
  if (!turns) return undefined;
  const items = sessionCandidates(messages, minChars).filter((c) => c.item && c.at[0] < at);
  const shown = items.slice(-INDEX_MAX);
  const earlier = items.length - shown.length;
  return [
    ...(shown.length ? [text('session.summary_index', { turns: String(turns) })] : []),
    ...(earlier > 0 ? [text('session.summary_more', { count: String(earlier), from: items[0]!.id, to: items[earlier - 1]!.id })] : []),
    ...shown.map((c) => text('session.summary_line', { id: c.id, what: c.what, chars: numberText(stripMarks(c.own).length) })),
    text('session.summary_turns', { turns: String(turns) }),
  ].join('\n');
}

// The view with that after its summary (context/request-view).
export function withSummaryIndex(view: Message[], history: Message[], minChars: number): Message[] {
  const index = summaryIndex(history, minChars);
  if (!index) return view;
  return view.map((m) => {
    const k = m.parts.findIndex((p) => p.type === 'text' && p.context === 'summary' && p.source === 'compaction');
    return k < 0 ? m : { ...m, parts: [...m.parts.slice(0, k + 1), { type: 'text', context: 'summary', source: SUMMARY_INDEX_SOURCE, text: index }, ...m.parts.slice(k + 1)] };
  });
}
