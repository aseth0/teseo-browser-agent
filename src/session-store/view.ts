// What a request carries of the session store's items (session-store/items): each whole while fewer than
// `wholeFor` requests carried it, then its reference line in its place (what went after a tool result
// between the model's steps stays after the line). One a compaction would trim goes as its reference
// too, so the model can still get it back. Only what is sent: the history keeps every item whole.
import { text } from '../core/model-texts';
import { escapeRegExp } from '../core/util';
import type { Message, Part } from '../core/types';
import { keptFrom } from '../core/turns';
import { placeKey, referenceLine, sessionCandidates, type SessionItem } from './items';

// The note a cut gives (result.cut_read_more), as it reads now: its values may carry origin marks.
const MARKS = '[\\uE000-\\uE0FF]*';
function readMoreNote(): RegExp {
  const pattern = escapeRegExp(text('result.cut_read_more'))
    .replace(/\\\{(shown|total)\\\}/g, `${MARKS}(\\d+)${MARKS}`)
    .replace(/\\\{id\\\}/g, `${MARKS}([^"\\uE000-\\uE0FF]+)${MARKS}`);
  return new RegExp(pattern);
}

// Where a text was cut for tools.read_more: where, of how much, and the id its rest is kept by.
export function readMoreCut(s: string): { shown: string; total: string; kept: string; at: number; end: number } | undefined {
  const m = readMoreNote().exec(s);
  return m ? { shown: m[1]!, total: m[2]!, kept: m[3]!, at: m.index, end: m.index + m[0].length } : undefined;
}

// The same note, pointing at session.read.
function rewriteCut(s: string, id: string): string {
  const cut = readMoreCut(s);
  return cut ? s.slice(0, cut.at) + text('result.cut_session_read', { shown: cut.shown, total: cut.total, id }) + s.slice(cut.end) : s;
}

// Whether a compaction trims the message at `i`: before it, or among those it keeps but trims (`inner`),
// for what it trims (results; attached files go with the page blocks).
function compactedAt(messages: Message[], kind: 'result' | 'file'): (i: number) => boolean {
  const regions = messages.flatMap((m, k) => {
    const c = m.compaction;
    if (!c || !(kind === 'result' ? c.trimmed.toolResults : c.trimmed.pages)) return [];
    return [{ before: keptFrom(m, k), innerEnd: k + (c.inner ?? 0) }];
  });
  return (i) => regions.some((r) => i < r.before || (i >= r.before && i < r.innerEnd));
}

export function sessionView(messages: Message[], { wholeFor, minChars }: { wholeFor: number; minChars: number }): Message[] {
  // Also a candidate that is no item (the skill being followed, a session tool's own answer) when it was
  // cut for length: it stays whole, but its note must name a tool that is offered (session.read by its
  // reference, session-store/read readable; tools.read_more is not, with the store on).
  const items = sessionCandidates(messages, minChars).filter((c) => c.item || readMoreCut(c.own));
  if (!items.length) return messages;
  const compacted = { result: compactedAt(messages, 'result'), file: compactedAt(messages, 'file') };
  const byPlace = new Map(items.map((c) => [placeKey(c.at), c]));
  const shown = (c: SessionItem, p: Part): Part => {
    const ref = c.item && (c.sent >= wholeFor || compacted[c.kind](c.at[0]));
    if (p.type === 'tool_result') {
      const content = ref ? referenceLine(c) + c.after : rewriteCut(c.own, c.id) + c.after;
      return content === p.content ? p : { ...p, content };
    }
    if (p.type !== 'text') return p;
    const t = ref ? referenceLine(c) : rewriteCut(p.text, c.id);
    return t === p.text ? p : { ...p, text: t };
  };
  return messages.map((m, i) => {
    let changed = false;
    const parts = m.parts.map((p, j) => {
      const c = byPlace.get(placeKey([i, j]));
      const out = c ? shown(c, p) : p;
      changed ||= out !== p;
      return out;
    });
    return changed ? { ...m, parts } : m;
  });
}
