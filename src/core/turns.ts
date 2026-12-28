// What a conversation's messages say of its turns and calls, for compaction (context/compaction), the shortening during a turn (context/in-run) and the session store (session-store/). A
// leaf (it imports only core/types), so that neither directory imports the other
// for these.
import type { Message, Part } from './types';

// Whether the message at `i` starts a turn: yours, after one that is not.
export const startsTurn = (m: Message, i: number, all: readonly Message[]) => m.role === 'user' && all[i - 1]?.role !== 'user';
// Where each turn starts, of those before `before` (default: all).
export const turnStarts = (messages: readonly Message[], before = messages.length) => messages.flatMap((m, i, all) => (i < before && startsTurn(m, i, all) ? [i] : []));
// How many turns start before `at`.
export const turnsBefore = (messages: readonly Message[], at: number) => turnStarts(messages, at).length;

// Of each message, how many requests carried it already: the assistant messages after it.
export function assistantsAfter(messages: readonly Message[]): number[] {
  const out: number[] = [];
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    out[i] = count;
    if (messages[i]!.role === 'assistant') count++;
  }
  return out;
}

// The tool each call in the messages is to, by the call's id.
export const callNames = (messages: readonly Message[]) =>
  new Map(messages.flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_call' ? [[p.id, p.name] as const] : []))));

type ToolResultPart = Extract<Part, { type: 'tool_result' }>;
// A tool result's own content, and what went after it between the model's steps (memory, bookmarks),
// which stays when the result is cut: by compaction as by the shortening during a turn (context/in-run).
export function splitAttached(p: ToolResultPart): { own: string; after: string } {
  const attached = (p.attached ?? []).map((a) => `\n\n${a.text}`).join('');
  const after = attached && p.content.endsWith(attached) ? attached : '';
  return { own: p.content.slice(0, p.content.length - after.length), after };
}

// The first message a compaction leaves as it is: the one it is on, or the next when it covers that one
// too (Compaction.through).
export const keptFrom = (m: Message, i: number) => i + (m.compaction?.through ? 1 : 0);
