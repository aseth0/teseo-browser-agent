// What a scheduled task's agent is given: the task's message with {before} and {after} filled in from its
// check (in untrusted blocks for the model, plain in the chat), with a note that the task sent it; and how much
// of its session the model gets (the last two runs before this one: the session keeps them all).
import { appendContext, type ContextItem } from '../core/messages';
import { neutralizeTags, text } from '../core/model-texts';
import type { Message } from '../core/types';
import { whenText } from './schedule';
import type { ScheduledTask } from './types';

export const RUNS_KEPT = 2; // the earlier runs the model gets
export const SCHEDULED_SOURCE = 'Scheduled task';

export interface CheckValues {
  before?: string | null;
  after?: string | null;
  source?: string; // where they were read (a site, an address)
}

// The message as typed in the task, its placeholders filled by `fill` (none for a value it has not).
const filled = (message: string, values: CheckValues, fill: (which: 'before' | 'after', value: string | null | undefined) => string) =>
  message.trim().replace(/\{(before|after)\}/g, (_m, name: 'before' | 'after') => fill(name, values[name]));

// The user's message of a run: `earlier`, how many runs of the task the model does not get.
export function runMessage(task: Pick<ScheduledTask, 'name' | 'when'>, message: string, values: CheckValues, earlier: number): Message {
  const missing = text('scheduled.value_missing');
  const forModel = filled(message, values, (which, v) =>
    v === null || v === undefined ? missing : text('scheduled.check_value', { source: `${values.source ?? 'check'}, ${which}`, value: neutralizeTags(v) }),
  );
  const shown = filled(message, values, (_which, v) => (v === null || v === undefined ? missing : v));
  const items: ContextItem[] = [
    { kind: 'tool', source: SCHEDULED_SOURCE, text: text('scheduled.run_note', { task: task.name, when: whenText(task.when) }) },
    ...(earlier > 0 ? [{ kind: 'tool' as const, source: SCHEDULED_SOURCE, text: text('scheduled.earlier_runs', { count: String(earlier) }) }] : []),
  ];
  return appendContext([{ role: 'user', parts: [{ type: 'text', text: forModel, ...(shown !== forModel && { shown }) }] }], items)[0]!;
}

// Where the model's view of the session starts: at the earlier of the last RUNS_KEPT runs (`starts`: where
// each run's message is), and how many runs it leaves out. 0: from the first message.
export function modelFrom(length: number, starts: readonly number[] = []): { from: number; earlier: number } {
  const runs = starts.filter((i) => i >= 0 && i < length);
  if (runs.length <= RUNS_KEPT) return { from: 0, earlier: 0 };
  return { from: runs[runs.length - RUNS_KEPT]!, earlier: runs.length - RUNS_KEPT };
}
