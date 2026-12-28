// The tasks that run in the background, from the model's side: one started (background.start: a script it writes
// then, or one of the user's script tools), those of its conversation listed, a task's log read, a message sent to
// it (its script's receive()), and one stopped. Built in, a group of their own (core/tool-groups), offered as any
// tool. A task goes on where the background hosts it (ToolContext startJob, background/scripts), its chat going on
// by itself as its wake says (and at its wake() calls).
import { text } from '../../core/model-texts';
import { wrappedResultMax } from '../../core/limits';
import { cutAndKeep } from '../../core/kept-results';
import { BACKGROUND_GROUP } from '../../core/tool-groups';
import { toWireName } from '../../core/tool-registry';
import type { Tool, ToolContext } from '../../core/types';
import { isObject } from '../../core/util';
import { isGoing, latestFirst, loadScriptRuns, takeScriptEnd, takeScriptNews, unreadLines, type ScriptRunning } from '../../script/runs';
import { returnedText, scriptLog, stateBrief, stateSaid } from '../../script/run-text';
import { fields, optBoolean } from '../define';
import { SCRIPT_BASE, scriptTool, type ScriptRunner } from './script-tool';
import { customToolStore } from './store';
import type { CustomTool } from './types';
export { SCRIPT_RUN_TOOLS } from '../../script/runs';

const START = 'background.start';
const TASK_NAME = 'script'; // a script the model writes, unnamed
const OWN = { source: 'custom', group: BACKGROUND_GROUP, siteless: true } as const; // never a custom tool's base; no page of its own

// Only one this conversation started: never another's.
async function ourTask(args: unknown, ctx: ToolContext): Promise<ScriptRunning> {
  const id = String(fields(args).id);
  const r = (await loadScriptRuns()).find((x) => x.id === id && x.conversationId === ctx.conversationId);
  if (!r) throw new Error(`This conversation has no task ${id} in the background.`);
  return r;
}

// Whether its log has something the model has not got: new lines, or its end.
const hasNews = (r: ScriptRunning) => (!isGoing(r) && !r.over) || r.lines > (r.told ?? 0);

// What hosts the tasks (background/scripts): stopping one, and a message for one (how many wait, none: it does
// not run). `runner`: how a script runs (script/away).
export interface TaskHost {
  stop: (id: string) => boolean;
  send: (id: string, text: string) => number | undefined;
}

export function backgroundTaskTools(host: TaskHost, runner: ScriptRunner): Tool[] {
  return [
    backgroundStart(runner),
    {
      name: 'background.list',
      description: 'Lists the tasks running in the background from this conversation, and those that ended lately: each with its id, its name, its state and step, and whether its log has news. It stops none.',
      inputSchema: { type: 'object', properties: {} },
      ...OWN,
      effect: 'read',
      run: async (_args, ctx) => {
        const ours = latestFirst((await loadScriptRuns()).filter((r) => r.conversationId === ctx.conversationId));
        if (!ours.length) return { type: 'text', text: text('result.scripts_list_empty') };
        const lines = ours.map((r) => text('result.scripts_list_line', { id: r.id, name: r.tool, state: stateBrief(r), news: hasNews(r) ? text('result.scripts_list_news') : '' }));
        return { type: 'text', text: text('result.scripts_list', { scripts: lines.join('\n') }) };
      },
    },
    {
      name: 'background.read',
      description: 'Reads the log of a task running in the background from this conversation: what is new since you last got it, or all of it with all=true. Reading it does not stop the task.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, all: { type: 'boolean' } }, required: ['id'] },
      ...OWN,
      effect: 'read',
      run: async (args, ctx) => {
        const r = await ourTask(args, ctx);
        const over = !isGoing(r);
        const was = (over ? await takeScriptEnd(r.id) : await takeScriptNews(r.id)) ?? r; // told here: its chat does not go on with it too
        const { lines, dropped } = optBoolean(fields(args).all) ? { lines: was.log, dropped: was.lines - was.log.length } : unreadLines(was);
        const kept = lines.length ? cutAndKeep(scriptLog(lines, dropped), 'toolResult', { conversationId: ctx.conversationId, source: 'background.read', max: wrappedResultMax(ctx) }) : '';
        const at = { id: was.id, state: stateSaid(was) };
        return { type: 'text', text: (kept ? text('result.script_log', { ...at, lines: kept }) : text('result.script_log_empty', at)) + returnedText(was) };
      },
    },
    {
      name: 'background.send',
      description: 'Sends a message to a task running in the background from this conversation, by its id: its script gets it with await receive(). Messages wait in order until it reads them.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, message: { type: 'string', description: 'The text it gets.' } }, required: ['id', 'message'] },
      ...OWN,
      effect: 'read', // it reaches no site: what the task then does is asked as its own calls
      run: async (args, ctx) => {
        const r = await ourTask(args, ctx);
        const count = isGoing(r) ? host.send(r.id, String(fields(args).message ?? '')) : undefined;
        if (count === undefined) return { type: 'text', text: `The task ${r.id} is not running: it ${stateSaid(r)}.`, isError: true };
        return { type: 'text', text: text('result.task_sent', { id: r.id, count: String(count) }) };
      },
    },
    {
      name: 'background.stop',
      description: 'Stops a task running in the background from this conversation, by its id.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      ...OWN,
      effect: 'read',
      run: async (args, ctx) => {
        const r = await ourTask(args, ctx);
        if (!isGoing(r) || !host.stop(r.id)) return { type: 'text', text: `The task ${r.id} is not running: it ${stateSaid(r)}.`, isError: true };
        return { type: 'text', text: text('result.script_stopped', { id: r.id }) };
      },
    },
  ];
}

const WAKE_KEYS = ['wake', 'wakeMinutes'];

// background.start: a script the model writes now, run as a script tool would that has no site (no request(), so
// no key, session or cookie) and calls only the tools of `uses`, each among those the chat offers now and asked as
// the model's call; or one of the user's script tools, offered to the chat, by its name. Either runs in the
// background whatever its own tick, with its limits; confirmed every time, the card showing the whole script and
// the wake to change. Where nothing hosts it (an agent asked by another, a scheduled run), it runs in the turn.
function backgroundStart(runner: ScriptRunner): Tool {
  // The tool it runs, and that tool's arguments (with the wake): one made for the call.
  const resolve = async (args: unknown, ctx: ToolContext): Promise<{ tool: Tool; args: Record<string, unknown>; code?: string }> => {
    const a = fields(args);
    const wake = Object.fromEntries(WAKE_KEYS.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
    // None said (a run that is not the chat's loop): no tool, rather than any.
    const offered = new Set((ctx.offered?.() ?? []).map(toWireName));
    const has = (name: string) => offered.has(toWireName(name));
    if (typeof a.script === 'string' && a.tool !== undefined) throw new Error('Give either script or tool, not both.');
    if (typeof a.script === 'string') {
      if (!a.script.trim()) throw new Error('The script is empty.');
      const uses = a.uses === undefined ? [] : Array.isArray(a.uses) && a.uses.every((u) => typeof u === 'string' && u.trim()) ? (a.uses as string[]).map((u) => u.trim()) : undefined;
      if (!uses) throw new Error('uses takes a list of tool names, e.g. ["web.read"].');
      const own = uses.filter((u) => toWireName(u).startsWith('background__'));
      if (own.length) throw new Error(`A task cannot call ${own.join(', ')}: the tasks' own tools are yours, not a script's.`);
      const lacking = uses.filter((u) => !has(u));
      if (lacking.length) throw new Error(`The script can call only tools you have now; not ${lacking.join(', ')}.`);
      const name = typeof a.name === 'string' && a.name.trim() ? a.name.trim() : TASK_NAME;
      const custom: CustomTool = { id: `task-${name}`, enabled: true, name, description: '', base: SCRIPT_BASE, params: {}, http: { method: 'GET', url: '' }, script: a.script, background: true, ...(uses.length && { uses }) };
      return { tool: scriptTool(custom, { type: 'object', properties: {} }, runner), args: wake, code: a.script };
    }
    if (typeof a.tool !== 'string' || !a.tool.trim()) throw new Error('Give script (the code to run) or tool (one of the user\'s script tools, by its name).');
    const custom = (await customToolStore.load()).find((c) => c.enabled && c.base === SCRIPT_BASE && toWireName(c.name) === toWireName(String(a.tool)));
    if (!custom || !custom.http || !custom.script) throw new Error(`"${a.tool}" is not a script tool of the user's that is switched on.`);
    if (!has(custom.name)) throw new Error(`"${custom.name}" is not among the tools you have now.`);
    const given = isObject(a.args) ? a.args : {};
    const inputs = Object.fromEntries((custom.inputs ?? []).map((i) => [i.name, { type: i.type, description: i.description }]));
    const required = (custom.inputs ?? []).filter((i) => i.required).map((i) => i.name);
    return { tool: scriptTool({ ...custom, background: true }, { type: 'object', properties: inputs, ...(required.length && { required }) }, runner), args: { ...given, ...wake } };
  };
  // The start's arguments with what the user changed on the card: the wake and the script's own at the top; a
  // script tool's parameters under args.
  const back = (args: unknown, changed: Record<string, unknown>) => {
    const a = fields(args);
    if (typeof a.script === 'string') return { ...a, ...changed };
    const top = Object.fromEntries(Object.entries(changed).filter(([k]) => WAKE_KEYS.includes(k)));
    const own = Object.fromEntries(Object.entries(changed).filter(([k]) => !WAKE_KEYS.includes(k)));
    return { ...a, ...top, args: own };
  };
  return {
    name: START,
    description: "Starts a task that runs in the background: a script you write now (script, with the tools it calls in uses), or one of the user's script tools by its name (tool, with its args). The user is asked first and sees the script. It answers at once with the task's id; the task goes on after this turn, and wake says when this conversation goes on by itself.",
    inputSchema: {
      type: 'object',
      properties: {
        script: { type: 'string', description: 'JavaScript: the body of an async function. It has tool(name, args) for the tools in uses, note(text), wake(text), receive(seconds), plan([titles]), step(n, detail) and sleep(seconds); no site, and nothing else. What it returns ends the task.' },
        uses: { type: 'array', items: { type: 'string' }, description: 'The tools the script calls with tool(name, args), by name: only tools you have, each asked as when you call it.' },
        name: { type: 'string', description: `A short name for the task, shown to the user and in background__list. Defaults to "${TASK_NAME}".` },
        tool: { type: 'string', description: "Instead of script: one of the user's script tools, by its name." },
        args: { type: 'object', description: 'With tool: its arguments.' },
        wake: { type: 'string', enum: ['end', 'step', 'interval', 'call', 'never'], description: 'When this conversation goes on by itself: "end" (default), "step", "interval" (every wakeMinutes, if there is news), "call" (only when the script calls wake(), and once it ends) or "never". Each one is a turn: use "step" only when each step matters.' },
        wakeMinutes: { type: 'number', description: 'Minutes between wakes, with wake "interval". Defaults to 10' },
      },
    },
    ...OWN,
    effect: 'write',
    alwaysAsk: true,
    describe: async (args, ctx) => {
      const made = await resolve(args, ctx);
      const card = await made.tool.describe!(made.args, ctx);
      // The whole script, never cut: what the user allows. Editable there, as the call's own argument.
      return { ...card, details: [...(made.code === undefined ? [] : [{ label: 'script', value: made.code, code: true, edit: { field: 'script', value: made.code, kind: 'text' as const, lines: 'text' as const, required: true } }]), ...(card.details ?? [])] };
    },
    editsArguments: true,
    withEdits: async (args, edits, ctx) => {
      const { script, ...rest } = edits;
      const made = await resolve(args, ctx);
      const changed = (await made.tool.withEdits!(made.args, rest, ctx)) as Record<string, unknown>;
      return back(script === undefined ? args : { ...fields(args), script }, changed);
    },
    run: async (args, ctx) => {
      const made = await resolve(args, ctx);
      return made.tool.run(made.args, ctx);
    },
  };
}
