// scheduled.list and scheduled.create: the model sees the user's scheduled tasks and schedules one. It lists and
// creates only: editing, deleting and switching tasks stay the user's (Agents Panel → Scheduled). A task it
// creates is confirmed first on a card where the user may change its name, when it runs, its message and its
// agent; its agent always asks before acting ("act without asking" is only the user's, in the form), and it
// has no check (page and HTTP checks are the form's). Offered to every chat with tools, in a group of their own
// (core/tool-groups "scheduled"), on unless switched off in Settings → Tools. A run of a scheduled task is not
// offered scheduled.create unless its tools name it (background/agent-run): a task does not schedule tasks by
// itself.
import { DEFAULT_AGENT_ID, DEFAULT_AGENT_NAME } from '../agents/builtins';
import { agentById, agentStore, type AgentProfile } from '../agents/profiles';
import { stripMarks, text } from '../core/model-texts';
import type { ActionDescription, Tool, ToolContext } from '../core/types';
import { fields, optFinite } from '../tools/define';
import { nameArg, reviewedSaveTool } from '../tools/reviewed-save';
import { cronProblem } from './cron';
import { localAt, nextRunAt, onceAt, whenText } from './schedule';
import { loadRuns, loadStates, taskStore } from './store';
import type { ScheduledTask, TaskRun, TaskState, When } from './types';

export const SCHEDULED_LIST = 'scheduled.list';
export const SCHEDULED_CREATE = 'scheduled.create';
export const SCHEDULED_GROUP = 'scheduled';
const RUNS_LISTED = 10;
const MESSAGE_SHOWN = 160;

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const agentNameOf = (agents: AgentProfile[], id: string | undefined) => agentById(agents, id)?.name ?? DEFAULT_AGENT_NAME;

// When it runs next, as the model reads it ("—": on an event, or none).
const nextOf = (task: ScheduledTask, state: TaskState | undefined, now: number) => {
  if (!task.enabled) return '—';
  const at = state?.nextAt && state.nextAt > now ? state.nextAt : nextRunAt(task.when, now);
  return at ? localAt(at).replace('T', ' ') : '—';
};
const runLine = (r: TaskRun) => text('result.scheduled_run_line', { at: localAt(r.at).replace('T', ' '), outcome: r.outcome, changed: r.before !== undefined && r.after !== undefined && r.before !== r.after && r.outcome !== 'no-change' ? ', changed' : '' });
const doesOf = (task: ScheduledTask, agents: AgentProfile[]) =>
  task.then.kind === 'agent' ? text('scheduled.does_agent', { agent: agentNameOf(agents, task.then.agentId), message: cut(task.then.message.replace(/\s+/g, ' ').trim(), MESSAGE_SHOWN) }) : task.then.kind === 'tell' ? text('scheduled.does_tell') : task.then.tool;
function taskLine(task: ScheduledTask, state: TaskState | undefined, runs: TaskRun[], agents: AgentProfile[], now: number) {
  const last = runs[0];
  return text('result.scheduled_list_line', { id: task.id, name: task.name, state: task.enabled ? 'on' : 'off', when: whenText(task.when), does: doesOf(task, agents), next: nextOf(task, state, now), last: last ? `${localAt(last.at).replace('T', ' ')}, ${last.outcome}` : '—' });
}

// ---- scheduled.create: from the call's arguments to a task ----

interface Draft {
  task: ScheduledTask;
  agents: AgentProfile[];
  problems: string[];
  next?: number;
}

// When it runs, from the call: an object with one of at, in_minutes, cron or start; or, as the card edits it, a text
// (`edited`): a local date and time, a cron line, or "start".
export function whenFrom(raw: unknown, now: number): { when?: When; problem?: string } {
  const w = fields(raw);
  const edited = typeof raw === 'string' ? raw : typeof w.edited === 'string' ? w.edited : undefined;
  if (edited !== undefined) {
    const t = edited.trim();
    if (/^(start|browser start|when the browser starts)$/i.test(t)) return { when: { kind: 'start' } };
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}$/.test(t)) return onceWhen(t.replace(' ', 'T'), now);
    return cronWhen(t);
  }
  const given = (['at', 'in_minutes', 'cron', 'start'] as const).filter((k) => w[k] !== undefined && w[k] !== false && w[k] !== '');
  if (given.length !== 1) return { problem: 'when takes one of at, in_minutes, cron or start.' };
  if (given[0] === 'start') return { when: { kind: 'start' } };
  if (given[0] === 'cron') return cronWhen(String(w.cron));
  if (given[0] === 'at') return onceWhen(String(w.at).trim(), now);
  const minutes = optFinite(w.in_minutes);
  if (minutes === undefined || minutes < 1) return { problem: 'in_minutes is 1 at least.' };
  return { when: { kind: 'once', at: localAt(Math.ceil((now + minutes * 60_000) / 60_000) * 60_000) } };
}
function onceWhen(at: string, now: number): { when?: When; problem?: string } {
  const t = onceAt(at);
  if (t === undefined) return { problem: `at is a local date and time, YYYY-MM-DDTHH:MM (it is now ${localAt(now)}).` };
  if (t <= now) return { problem: `${at} has passed (it is now ${localAt(now)}): choose a later time.` };
  return { when: { kind: 'once', at } };
}
function cronWhen(line: string): { when?: When; problem?: string } {
  const problem = cronProblem(line.trim());
  return problem ? { problem } : { when: { kind: 'cron', cron: line.trim() } };
}
// As the card shows it to edit: a date and time, a cron line, or "start".
const whenSource = (when: When) => (when.kind === 'once' ? when.at : when.kind === 'cron' ? when.cron : 'start');

async function draftTask(raw: unknown, ctx: ToolContext, now = Date.now()): Promise<Draft> {
  const args = fields(raw);
  const agents = await agentStore.load();
  const problems: string[] = [];
  const name = nameArg(raw);
  if (!name) problems.push('Give the task a name.');
  const { when, problem } = whenFrom(args.when, now);
  if (problem) problems.push(problem);
  const message = typeof args.message === 'string' ? args.message.trim() : '';
  const wantsAgent = args.then === 'agent' || (args.then === undefined && !!message);
  if (wantsAgent && !message) problems.push('An agent task needs a message: what its agent is to do on each run.');
  if (!wantsAgent && args.then !== 'tell') problems.push('then is "tell" or "agent".');
  // Its agent: the one named, else the one calling.
  let agentId: string | undefined;
  const named = typeof args.agent === 'string' ? args.agent.trim() : '';
  if (wantsAgent && named && named.toLowerCase() !== DEFAULT_AGENT_NAME.toLowerCase()) {
    const found = agents.find((a) => a.enabled && a.name.toLowerCase() === named.toLowerCase());
    if (found) agentId = found.id;
    else problems.push(`No agent is named "${named}". Agents: ${[DEFAULT_AGENT_NAME, ...agents.filter((a) => a.enabled).map((a) => a.name)].join(', ')}.`);
  } else if (wantsAgent && !named && ctx.agentId && ctx.agentId !== DEFAULT_AGENT_ID && agentById(agents, ctx.agentId)) agentId = ctx.agentId;
  const task: ScheduledTask = {
    id: crypto.randomUUID(),
    enabled: true,
    name,
    when: when ?? { kind: 'start' },
    check: { kind: 'none' },
    then: wantsAgent ? { kind: 'agent', message, mode: 'ask', ...(agentId && { agentId }), ...(ctx.project && { projectId: ctx.project.id }) } : { kind: 'tell' },
    createdAt: now,
    createdBy: 'model',
  };
  const next = when && nextRunAt(when, now);
  return { task, agents, problems, ...(next && { next }) };
}

function card({ task, agents, next }: Draft, ctx: ToolContext): ActionDescription {
  const then = task.then;
  return {
    summary: `Schedule the task "${task.name}"`,
    details: [
      { label: 'When', value: `${whenText(task.when)}${task.when.kind === 'cron' ? ` (${task.when.cron})` : ''}${next ? `: first run ${localAt(next).replace('T', ' at ')}` : ''}` },
      ...(then.kind === 'agent'
        ? [
            { label: 'Then', value: 'Its agent gets the message, in the task’s own session, and asks before acting' },
            { label: 'Message', value: then.message },
            { label: 'Agent', value: agentNameOf(agents, then.agentId) },
            ...(ctx.project ? [{ label: 'Project', value: ctx.project.name }] : []),
          ]
        : [{ label: 'Then', value: 'A notification with its name; no model' }]),
      { label: 'Runs', value: 'Only while the browser is open. You have it in Agents Panel → Scheduled, to change, switch off or delete.' },
    ],
  };
}

export function scheduledTools(): Tool[] {
  const list: Tool = {
    name: SCHEDULED_LIST,
    description: stripMarks(text('scheduled.list_description')),
    inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
    source: 'browser',
    group: SCHEDULED_GROUP,
    effect: 'read',
    siteless: true,
    run: async (args) => {
      const [tasks, states, runs, agents] = await Promise.all([taskStore.load(), loadStates(), loadRuns(), agentStore.load()]);
      const now = Date.now();
      const id = String(fields(args).id ?? '').trim();
      if (id) {
        const task = tasks.find((t) => t.id === id);
        if (!task) return { type: 'text', text: `No scheduled task has the id "${id}". ${SCHEDULED_LIST.replace('.', '__')} lists them.`, isError: true };
        const own = runs[id] ?? [];
        const line = taskLine(task, states[id], own, agents, now);
        return { type: 'text', text: own.length ? text('result.scheduled_task', { task: line, runs: own.slice(0, RUNS_LISTED).map(runLine).join('\n') }) : `${line}\n${text('result.scheduled_no_runs')}` };
      }
      if (!tasks.length) return { type: 'text', text: text('result.scheduled_list_empty') };
      return { type: 'text', text: text('result.scheduled_list', { count: String(tasks.length), tasks: tasks.map((t) => taskLine(t, states[t.id], runs[t.id] ?? [], agents, now)).join('\n') }) };
    },
  };
  const create = reviewedSaveTool<Draft>(
    {
      name: SCHEDULED_CREATE,
      description: stripMarks(text('scheduled.create_description')),
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          when: { type: 'object', properties: { at: { type: 'string' }, in_minutes: { type: 'number' }, cron: { type: 'string' }, start: { type: 'boolean' } } },
          then: { type: 'string', enum: ['tell', 'agent'] },
          message: { type: 'string' },
          agent: { type: 'string' },
        },
        required: ['name', 'when', 'then'],
      },
      source: 'browser',
    },
    {
      draft: (args, ctx) => draftTask(args, ctx),
      review: (draft, _args, ctx) => card(draft, ctx),
      save: async ({ task }) => {
        // Checked again as it is saved: a time that passed while the card waited.
        const now = Date.now();
        const next = nextRunAt(task.when, now);
        if (task.when.kind === 'once' && !next) throw new Error(`${task.when.at} has passed (it is now ${localAt(now)}): choose a later time.`);
        await taskStore.save({ ...task, createdAt: now });
        const nextText = next ? localAt(next).replace('T', ' ') : whenText(task.when).replace(/^./, (c) => c.toLowerCase());
        return text('result.scheduled_created', { name: task.name, id: task.id, when: whenText(task.when), next: nextText });
      },
      edit: {
        isUpdate: () => false,
        name: { of: (d) => d.task.name, kind: 'scheduled task' },
        fields: (d) => [
          { field: 'when.edited', label: 'When', value: whenSource(d.task.when) },
          ...(d.task.then.kind === 'agent' ? [{ field: 'message', label: 'Message', value: d.task.then.message, lines: 'text' as const }, { field: 'agent', label: 'Agent', value: agentNameOf(d.agents, d.task.then.agentId) }] : []),
        ],
      },
    },
  );
  return [list, { ...create, group: SCHEDULED_GROUP, siteless: true }];
}
