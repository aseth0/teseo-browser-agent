// A model sending the same call again (same tool, same arguments) in a turn, getting nothing new:
// - one that failed: the second failure says so after its error, and a third is not run;
// - one that worked and gave back the same result as before, with no action in between: the second
//   says so after its result, and a third is not run (core/agent-loop).
// Counted from the turn's messages, so a turn that goes on after the step limit counts what came before.
import { text } from './model-texts';
import type { ImagePayload, Message, Part, Tool } from './types';
import { stableJson } from './util';

export const BLOCK_AFTER = 2; // failures (or same results) of the same call in a turn, after which it is not run again

// The same key for the same arguments, whatever the order of their keys.
export const callKey = (name: string, args: unknown) => `${name} ${stableJson(args ?? {})}`;

// A call that worked and was refused for giving the same result again: not one of its failures.
// What was attached after it (memory, a plan reminder) does not change that.
const blockedSame = (p: Part) => p.type === 'tool_result' && !!p.isError && ownContent(p) === text('result.repeated_same_blocked');

// How many times each call failed in the latest turn (after your last message).
export function failuresInTurn(messages: Message[]): Map<string, number> {
  const from = messages.findLastIndex((m) => m.role === 'user') + 1;
  const keys = new Map<string, string>();
  const failed = new Map<string, number>();
  for (const m of messages.slice(from)) {
    for (const p of m.parts) {
      if (p.type === 'tool_call') keys.set(p.id, callKey(p.name, p.args));
      const key = p.type === 'tool_result' && p.isError && !blockedSame(p) ? keys.get(p.toolCallId) : undefined;
      if (key) failed.set(key, (failed.get(key) ?? 0) + 1);
    }
  }
  return failed;
}

// What a call's result is to the same-result guard:
// - 'counted': a read, whose same result again means the model learns nothing new;
// - 'changes': an action (or a tool not known): once it worked, what was read before may read otherwise;
// - 'free': a read that is made again by design, as waiting for the agents a panel runs.
export type RepeatKind = 'counted' | 'changes' | 'free';
const REPEAT_FREELY = new Set(['agent.wait']);
export const repeatKind = (tool: Pick<Tool, 'name' | 'effect'> | undefined): RepeatKind =>
  !tool || tool.effect !== 'read' ? 'changes' : REPEAT_FREELY.has(tool.name) ? 'free' : 'counted';

// A result as compared: its text and its images.
export const resultOf = (content: string, images?: ImagePayload[]) => (images?.length ? `${content}\n${images.map((i) => `${i.mediaType}:${i.data}`).join('\n')}` : content);

// The last result of each call in the turn (`id`: its call's) and how many times in a row it came back
// the same (a call not run for that counts too), since the last action that worked.
export type SameResults = Map<string, { result: string; times: number; id: string }>;

// A result's text as the tool gave it: without what was attached after it (memory, bookmarks) nor the
// same-result notice.
function ownContent(p: Extract<Part, { type: 'tool_result' }>): string {
  let content = p.content;
  const attached = p.attached?.length ? `\n\n${p.attached.map((a) => a.text).join('\n\n')}` : '';
  if (attached && content.endsWith(attached)) content = content.slice(0, -attached.length);
  const notice = `\n\n${text('result.repeated_same_result')}`;
  return content.endsWith(notice) ? content.slice(0, -notice.length) : content;
}

// The same results of the latest turn (after your last message); `kind` says what each tool's are.
export function sameResultsInTurn(messages: Message[], kind: (name: string) => RepeatKind): SameResults {
  const from = messages.findLastIndex((m) => m.role === 'user') + 1;
  const calls = new Map<string, { key: string; kind: RepeatKind }>();
  const same: SameResults = new Map();
  for (const m of messages.slice(from)) {
    for (const p of m.parts) {
      if (p.type === 'tool_call') calls.set(p.id, { key: callKey(p.name, p.args), kind: kind(p.name) });
      if (p.type !== 'tool_result') continue;
      const call = calls.get(p.toolCallId);
      if (!call) continue;
      const seen = same.get(call.key);
      if (blockedSame(p)) {
        if (seen) seen.times++;
      } else if (p.isError) continue;
      else if (call.kind === 'changes') same.clear();
      else if (call.kind === 'counted') countResult(same, call.key, p.toolCallId, resultOf(ownContent(p), p.images));
    }
  }
  return same;
}

// Counts a call's result: its times in a row, 1 when it differs from the last, or when the last was
// left out of what the model was sent (`leftOut`: it was told to call again if it needs it).
export function countResult(same: SameResults, key: string, id: string, result: string, leftOut: ReadonlySet<string> = new Set()): number {
  const seen = same.get(key);
  if (seen?.result === result && !leftOut.has(seen.id)) {
    seen.id = id;
    return ++seen.times;
  }
  same.set(key, { result, times: 1, id });
  return 1;
}

// The calls (by id) whose results the model's latest request did not send whole: shortened during the
// turn (context/in-run) or squeezed, a screenshot left out.
export function leftOutOf(messages: Message[], sent: Message[]): Set<string> {
  const whole = new Map<string, Extract<Part, { type: 'tool_result' }>>();
  for (const m of messages) for (const p of m.parts) if (p.type === 'tool_result') whole.set(p.toolCallId, p);
  const out = new Set<string>();
  for (const m of sent) {
    for (const p of m.parts) {
      if (p.type !== 'tool_result') continue;
      const own = whole.get(p.toolCallId);
      if (own && (own.content !== p.content || (own.images?.length ?? 0) !== (p.images?.length ?? 0))) out.add(p.toolCallId);
    }
  }
  return out;
}
