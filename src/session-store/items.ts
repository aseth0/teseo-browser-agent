// What the session store holds: the long texts a conversation got from outside the model and your own
// typing (a tool's result; a file, a PDF, a tab's audio or a recording you attached), found by walking
// its messages, never stored apart. Each gets `s<n>`, n counting every candidate part in order whatever
// its size or state (every tool result, every text part you attached), so that a number never moves:
// the same messages give the same numbers in the background, in the panel's views and in a reopened
// conversation. A candidate that is not an item (too short, a screenshot, the skill being followed, a
// session tool's own result) takes its number and never shows it.
import { assistantsAfter, callNames, splitAttached } from '../core/turns';
import { text } from '../core/model-texts';
import { stripMarks } from '../core/origin-marks';
import { attachedByYou, fileOf, recordingOf } from '../core/sources';
import { toWireName } from '../core/tool-registry';
import type { Message, Part } from '../core/types';
import { SESSION_TOOLS } from './names';
import { ellipsis, numberText } from '../core/util';

export { SESSION_TOOLS }; // kept here too, where it was first exported from
const SESSION_WIRE = new Set(SESSION_TOOLS.map(toWireName));
// Whether a call is to one of the session tools (by its name as the call has it).
export const sessionToolResult = (name: string | undefined) => SESSION_WIRE.has(toWireName(name ?? ''));
const SKILL_READS = new Set(['skills.load', 'skills.read_reference'].map(toWireName));

export interface SessionItem {
  id: string; // "s3"
  n: number;
  at: [message: number, part: number];
  kind: 'result' | 'file';
  name?: string; // the tool's, as the call has it
  callId?: string;
  source?: string; // an attached text's
  what: string; // how its reference names it
  own: string; // its text as stored (a result without what went after it)
  after: string; // what went after a result between the model's steps
  sent: number; // the requests that carried it already: the assistant messages after it
  item: boolean; // kept and referenced (false: a candidate that only takes its number)
}

type TextPart = Extract<Part, { type: 'text' }>;
// The key of a part's place in the messages (SessionItem.at), to find an item by the part.
export const placeKey = ([message, part]: readonly [number, number]) => `${message}:${part}`;

export const isAttachedText = (p: Part): p is TextPart => p.type === 'text' && p.context === 'page' && attachedByYou(p.source);

// A call's arguments as a reference names them: `name="value"`, values cut first, the whole at most WHAT_MAX.
const WHAT_MAX = 120;
const VALUE_MAX = 60;
function argsShort(args: unknown): string {
  if (!args || typeof args !== 'object') return '';
  const pairs = Object.entries(args as Record<string, unknown>).filter(([, v]) => v !== undefined);
  const shown = (v: unknown, max: number) => {
    const s = typeof v === 'string' ? v : JSON.stringify(v) ?? '';
    const cut = ellipsis(s, max);
    return typeof v === 'string' ? JSON.stringify(cut) : cut;
  };
  for (const max of [VALUE_MAX, 30, 12]) {
    const all = pairs.map(([k, v]) => `${k}=${shown(v, max)}`).join(', ');
    if (all.length <= WHAT_MAX) return all;
  }
  const all = pairs.map(([k, v]) => `${k}=${shown(v, 12)}`).join(', ');
  return ellipsis(all, WHAT_MAX);
}

export const callWhat = (name: string | undefined, args: unknown) => `${toWireName(name ?? 'a tool')}(${argsShort(args)})`;

function attachedWhat(source: string | undefined): string {
  const rec = recordingOf(source);
  if (rec) return `a recording of ${rec.site}`;
  return fileOf(source) ?? 'an attached file';
}

// Every candidate of the conversation, in order, with its number.
export function sessionCandidates(messages: Message[], minChars: number): SessionItem[] {
  const names = callNames(messages);
  const args = new Map(messages.flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_call' ? [[p.id, p.args] as const] : []))));
  const sent = assistantsAfter(messages);
  // The latest read of each skill: the model is following it.
  const latestSkillRead = new Map<string, string>();
  for (const m of messages)
    for (const p of m.parts)
      if (p.type === 'tool_result') {
        const name = toWireName(names.get(p.toolCallId) ?? '');
        if (SKILL_READS.has(name)) latestSkillRead.set(`${name}:${JSON.stringify(args.get(p.toolCallId) ?? {})}`, p.toolCallId);
      }
  const out: SessionItem[] = [];
  let n = 0;
  messages.forEach((m, i) =>
    m.parts.forEach((p, j) => {
      if (p.type === 'tool_result') {
        n++;
        const name = names.get(p.toolCallId);
        const wire = toWireName(name ?? '');
        const { own, after } = splitAttached(p);
        const skillKey = `${wire}:${JSON.stringify(args.get(p.toolCallId) ?? {})}`;
        const item = stripMarks(own).length >= minChars && !p.images?.length && !SESSION_WIRE.has(wire) && latestSkillRead.get(skillKey) !== p.toolCallId;
        out.push({ id: `s${n}`, n, at: [i, j], kind: 'result', name, callId: p.toolCallId, what: callWhat(name, args.get(p.toolCallId)), own, after, sent: sent[i]!, item });
      } else if (isAttachedText(p)) {
        n++;
        out.push({ id: `s${n}`, n, at: [i, j], kind: 'file', source: p.source, what: attachedWhat(p.source), own: p.text, after: '', sent: sent[i]!, item: stripMarks(p.text).length >= minChars });
      }
    }),
  );
  return out;
}

// The items only: what the session tools read and the model sees references of.
export const sessionItems = (messages: Message[], minChars: number) => sessionCandidates(messages, minChars).filter((c) => c.item);

// The line sent in its place: a function of the item alone, so it never changes once sent.
export const referenceLine = (item: SessionItem) => text('session.reference', { id: item.id, what: item.what, chars: numberText(stripMarks(item.own).length) });

// What now goes as its reference (session-store/view), for the chat's badges: the tool results by their
// call's id, the attached texts by their part.
export interface SessionRefs {
  calls: ReadonlyMap<string, string>;
  parts: ReadonlyMap<object, string>;
}
export const NO_SESSION_REFS: SessionRefs = { calls: new Map(), parts: new Map() };
export function sessionRefs(messages: Message[], { wholeFor, minChars }: { wholeFor: number; minChars: number }): SessionRefs {
  const referenced = sessionItems(messages, minChars).filter((c) => c.sent >= wholeFor);
  if (!referenced.length) return NO_SESSION_REFS;
  return {
    calls: new Map(referenced.flatMap((c) => (c.callId ? [[c.callId, c.id] as const] : []))),
    parts: new Map(referenced.map((c) => [messages[c.at[0]]!.parts[c.at[1]]!, c.id] as const)),
  };
}
