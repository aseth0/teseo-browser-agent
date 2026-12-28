// The result of a call the user stopped while it ran others inside it (core/messages markStopped): a script
// tool's steps, or what an agent asked (agent.ask) did. It says how far it got, for the model, and keeps
// those steps as the call's trace, for the user.
import { limit } from './limits';
import type { SubRun } from './live';
import { answerToolCalls } from './messages';
import { stripMarks, text, truncate } from './model-texts';
import type { Message, Part } from './types';
import { ellipsis } from './util';

type ToolCall = Extract<Part, { type: 'tool_call' }>;
type ToolResult = Extract<Part, { type: 'tool_result' }>;

// The most characters of each step's result: the first of these with which all of them fit in a tool result.
const STEP_MAX = [2000, 1000, 500, 250, 100];
const ARGS_SHARE = 0.3; // its arguments, of that

export function stoppedResult(call: ToolCall, run: SubRun | undefined): ToolResult {
  const live = (run?.live ?? []).filter((s) => s.text).map((s): Part => ({ type: s.kind, text: s.text }));
  const messages: Message[] = [...(run?.messages ?? []), ...(live.length ? [{ role: 'assistant' as const, parts: live }] : [])];
  const stopped: ToolResult = { type: 'tool_result', toolCallId: call.id, content: stepsText(run?.agent ?? '', messages) ?? text('result.stopped'), isError: true };
  if (!run || !messages.length) return stopped;
  // The step running gets a result too, as the call would without steps; an agent's run starts with its task.
  const steps = answerToolCalls(messages);
  return { ...stopped, trace: { agent: run.agent, ...(run.steps ? { messages: steps, steps: true } : { messages: [taskOf(call), ...steps] }) } };
}

const taskOf = (call: ToolCall): Message => {
  const task = (call.args as { task?: unknown } | null)?.task;
  return { role: 'user', parts: [{ type: 'text', text: typeof task === 'string' ? task : '' }] };
};

// None when it had begun no step.
function stepsText(tool: string, messages: Message[]): string | undefined {
  const parts = messages.flatMap((m) => m.parts);
  const count = parts.filter((p) => p.type === 'tool_call').length;
  if (!count) return undefined;
  const results = new Map(parts.flatMap((p) => (p.type === 'tool_result' ? [[p.toolCallId, stripMarks(p.content)] as const] : [])));
  const linesAt = (max: number) => {
    let n = 0;
    return parts
      .flatMap((p) => {
        if (p.type === 'text' && p.text.trim()) return [text('result.script_note', { text: truncate(stripMarks(p.text), 'toolResult', max) })];
        if (p.type !== 'tool_call') return [];
        const step = { n: String(++n), tool: p.name, args: ellipsis(JSON.stringify(p.args) ?? '', max * ARGS_SHARE) };
        const result = results.get(p.id);
        return [result === undefined ? text('result.stopped_step_running', step) : text('result.stopped_step', { ...step, result: truncate(result, 'toolResult', max) })];
      })
      .join('\n');
  };
  const room = limit('toolResult') - WRAP;
  let lines = '';
  for (const max of STEP_MAX) {
    lines = linesAt(max);
    if (lines.length <= room) break;
  }
  // What the steps answered comes from outside: in an untrusted block, as tools.read_more's part. Put in after
  // the text is filled, which would neutralize the block's own tags as any value's (texts/registry fill).
  const block = text('result.read_more', { tool, part: stripMarks(lines) });
  return text('result.stopped_steps', { count: String(count), steps: SLOT }).replace(SLOT, () => block);
}
const SLOT = '[[steps]]';
const WRAP = 400; // the text around the steps
