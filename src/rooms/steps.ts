// What an agent did for one answer, or does now, as the channel shows it behind its message's icons: its thoughts
// and its tool calls, in the order they came.
import type { LiveSegment } from '../core/live';
import type { Message, Part } from '../core/types';

type ToolCallPart = Extract<Part, { type: 'tool_call' }>;
type ToolResultPart = Extract<Part, { type: 'tool_result' }>;
export type Step = { kind: 'thought'; id: string; text: string } | { kind: 'tool'; id: string; call: ToolCallPart; result?: ToolResultPart };

export function stepsIn(messages: Message[], live: LiveSegment[] = []): Step[] {
  const results = new Map(messages.flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_result' ? [[p.toolCallId, p] as const] : []))));
  const done = messages.flatMap((m, i) => (m.role !== 'assistant' ? [] : m.parts.flatMap((p, j): Step[] => {
    if (p.type === 'reasoning' && p.text.trim()) return [{ kind: 'thought', id: `${i}.${j}`, text: p.text.trim() }];
    return p.type === 'tool_call' ? [{ kind: 'tool', id: p.id, call: p, result: results.get(p.id) }] : [];
  })));
  return [...done, ...live.flatMap((s, i): Step[] => (s.kind === 'reasoning' && s.text.trim() ? [{ kind: 'thought', id: `live${i}`, text: s.text.trim() }] : []))];
}

// The turn its session is on: from the last thing it was told.
export const lastTurn = (messages: Message[]): Message[] => messages.slice(Math.max(0, messages.findLastIndex((m) => m.role === 'user')));
