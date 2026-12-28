// The "script" base of custom tools: JavaScript for an API that takes several requests (a list, then
// a request for each item, merged), the body of an async function given `input` (the tool's own
// parameters) and `request(method, path, body)` to the tool's site. It runs in the script engine
// (script/quickjs), where it reaches nothing else; its requests go with the tool's headers and
// session (in `http`, as an HTTP request's: its url is the site). What it returns goes to the model as
// untrusted. It changes things unless the user ticked that it only reads, as an HTTP request.
import { neutralizeSecrets } from '../secrets';
import { limit, LIMIT_DEFS, limitFrom, wrappedResultMax, type LimitId } from '../../core/limits';
import { cutAndKeep } from '../../core/kept-results';
import { markValue, stripMarks, text } from '../../core/model-texts';
import { toWireName } from '../../core/tool-registry';
import type { Message, Tool, ToolContext } from '../../core/types';
import type { CustomTool } from './types';
import { inputValues } from './values';
import { argumentDetails, editableArguments } from '../../core/argument-details';
import type { ScriptAccess } from '../../script/request';
import type { ScriptProgress, ScriptRun, ScriptSteps } from '../../script/quickjs';
import type { ScriptExtras } from '../../script/away';
import { backgroundScript } from './background-script';

export const SCRIPT_BASE = 'script';

// Where a script runs: the background (script/away), or the page that tries it (Try).
// `timeMs`: all it may take (scriptTimeMs); one that calls tools takes its steps' instead.
export type ScriptRunner = (access: ScriptAccess, code: string, input: Record<string, unknown>, signal: AbortSignal, steps?: ScriptSteps, timeMs?: number, more?: ScriptExtras) => Promise<ScriptRun>;

// The limit of Settings → Limits a script's time is: backgroundScriptMinutes in the background, scriptStepsTime
// when it calls tools, else scriptTime.
type Timed = Pick<CustomTool, 'uses' | 'background'>;
export const scriptTimeLimit = (custom: Timed): LimitId => (custom.background ? 'backgroundScriptMinutes' : custom.uses?.length ? 'scriptStepsTime' : 'scriptTime');
const ownTimeLimit = (seconds: unknown): seconds is number => typeof seconds === 'number' && Number.isFinite(seconds);
// Its own (timeLimit), within that limit's range, or else the one in force.
export function scriptTimeMs(custom: Timed & Pick<CustomTool, 'timeLimit'>): number {
  const id = scriptTimeLimit(custom);
  if (!ownTimeLimit(custom.timeLimit)) return scriptTimeDefault(custom) * 1000;
  if (!custom.background) return limitFrom(id, custom.timeLimit) * 1000;
  const [min, max] = scriptTimeRange(custom);
  return Math.min(max, Math.max(min, custom.timeLimit)) * 1000;
}
// The limit in force and its range, in seconds.
const inSeconds = (custom: Timed) => (LIMIT_DEFS[scriptTimeLimit(custom)].unit === 'minutes' ? 60 : 1);
export const scriptTimeDefault = (custom: Timed): number => limit(scriptTimeLimit(custom)) * inSeconds(custom);
// What a script's own time may be: the range of the limit it replaces.
export const scriptTimeRange = (custom: Timed): [number, number] => {
  const [min, max] = LIMIT_DEFS[scriptTimeLimit(custom)].range!;
  return [min * inSeconds(custom), max * inSeconds(custom)];
};

// What a script returned, as text.
export const scriptAnswer = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value, null, 1));

// What the model gets, the script's answer worded as such; cut, its whole kept for tools.read_more (in
// `conversationId`'s). One that returned nothing says so: the model forgot its return.
export function scriptResult(tool: string, run: ScriptRun, at: { conversationId?: string; resultMax?: number } = {}): string {
  const result = run.value === null
    ? text('result.script_nothing')
    : markValue(cutAndKeep(scriptAnswer(run.value), 'toolResult', { conversationId: at.conversationId, source: tool, max: wrappedResultMax(at) }), 'tool');
  return text('result.script', { tool, count: String(run.requests), result });
}

// What the script gets as `input`: every parameter of the tool, null when not given (so that its name,
// a variable of its own too, is always there; undefined would not cross to the script engine).
export function scriptInput(custom: CustomTool, args: unknown): Record<string, unknown> {
  const given = inputValues(custom.inputs ?? [], args);
  return Object.fromEntries((custom.inputs ?? []).map((i) => [i.name, given[i.name] ?? null]));
}

// One that runs in the background (tools/custom/background-script) runs in the turn where nothing hosts it.
export function scriptTool(custom: CustomTool, inputSchema: Tool['inputSchema'], runner: ScriptRunner): Tool {
  return custom.background ? backgroundScript(custom, turnScript({ ...custom, background: undefined }, inputSchema, runner), runner) : turnScript(custom, inputSchema, runner);
}

function turnScript(custom: CustomTool, inputSchema: Tool['inputSchema'], runner: ScriptRunner): Tool {
  const access = custom.http!;
  const site = access.url ? new URL(access.url).host : '';
  const calls = !!custom.uses?.length; // a script that calls tools (its steps, tools/custom/script-tool's tool())
  return {
    name: custom.name,
    description: custom.description,
    inputSchema,
    source: 'custom',
    // Its steps are each asked as usual; its own requests, as a request to its site.
    effect: access.readOnly || !site ? 'read' : 'write',
    ...(!site && { siteless: true }),
    // The site policy is the site's, as for a request to it.
    describe: async (args) => ({
      summary: site ? `Run the script of ${custom.name} on ${site}` : `Run the script of ${custom.name}`,
      ...(site && { url: access.url }),
      details: [
        ...argumentDetails(args, inputSchema),
        ...(calls ? [{ label: 'Tools it calls', value: custom.uses!.join(', ') }] : []),
        ...(access.session ? [{ label: 'Signed in as you', value: `Sends your browser session for ${site}` }] : []),
      ],
    }),
    ...editableArguments(inputSchema),
    run: async (args, ctx: ToolContext) => {
      const steps = calls ? scriptSteps(custom, ctx) : undefined;
      const input = neutralizeSecrets(scriptInput(custom, args)); // the model's values cannot name a saved value
      const run = await (steps ? runner(access, custom.script ?? '', input, ctx.signal, steps.handlers, undefined, { progress: steps.progress }) : runner(access, custom.script ?? '', input, ctx.signal, undefined, scriptTimeMs(custom)));
      const data = run.value !== null ? { data: run.value } : {};
      if (!steps) return { type: 'text', text: scriptResult(custom.name, run, ctx), ...data };
      return { type: 'text', text: stepsResult(custom.name, run, steps, ctx), ...data, trace: { agent: custom.name, messages: steps.messages, steps: true } };
    },
  };
}

// The steps of a script that calls tools: each tool() runs as a call of the model's would (the policy,
// the user's confirmation), only for the tools in its uses, shown to the user as it goes; those with
// report, and its notes, go to the model with its answer.
function scriptSteps(custom: CustomTool, ctx: ToolContext) {
  // By their wire names: the script may write either ("browser.find" or "browser__find").
  const uses = new Set(custom.uses?.map(toWireName));
  const messages: Message[] = [];
  const reported: string[] = [];
  let taken = 0;
  const show = (message: Message) => {
    messages.push(message);
    ctx.emit?.(custom.name, message);
  };
  const handlers: ScriptSteps = {
    maxSteps: limit('scriptSteps'),
    timeMs: scriptTimeMs(custom),
    tool: async (name, args, report) => {
      if (!uses.has(toWireName(name))) throw new Error(`"${name}" is not among the tools this script calls (its uses: ${custom.uses!.join(', ')}).`);
      if (!ctx.callTool) throw new Error('This script calls tools: it runs only from a chat, not from another tool.');
      const n = ++taken;
      const id = `step-${n}`;
      show({ role: 'assistant', parts: [{ type: 'tool_call', id, name, args }] });
      const answer = await ctx.callTool(name, args);
      show({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content: answer.content, ...(answer.isError && { isError: true }) }] });
      if (report) reported.push(text('result.script_step', { n: String(n), tool: name, result: answer.content }));
      return { ok: !answer.isError, text: stripMarks(answer.content), ...(answer.data !== undefined && { data: answer.data }) };
    },
    note: (line) => {
      reported.push(text('result.script_note', { text: markValue(line, 'tool') }));
      show({ role: 'assistant', parts: [{ type: 'text', text: line }] });
    },
  };
  // Its plan, in the turn: a line under its call at each step, for the user.
  let titles: string[] = [];
  let at = 0;
  const progress: ScriptProgress = {
    plan: (list) => void ([titles, at] = [list, 0]),
    step: (n) => {
      if (n === at) return;
      at = n;
      show({ role: 'assistant', parts: [{ type: 'text', text: `Step ${n} of ${titles.length}: ${titles[n - 1]}` }] });
    },
  };
  return { handlers, progress, messages, reported, taken: () => taken };
}

// What the model gets from a script that calls tools: the steps it reported, then its answer (one that
// returned nothing and reported nothing says so).
function stepsResult(tool: string, run: ScriptRun, steps: ReturnType<typeof scriptSteps>, at: { conversationId?: string; resultMax?: number } = {}): string {
  const cut = (s: string) => cutAndKeep(s, 'toolResult', { conversationId: at.conversationId, source: tool, max: Math.floor(wrappedResultMax(at) / 2) });
  return text('result.script_steps', {
    tool,
    count: String(steps.taken()),
    steps: cut(steps.reported.join('\n\n')),
    result: run.value === null && !steps.reported.length ? text('result.script_nothing') : markValue(cut(scriptAnswer(run.value)), 'tool'),
  });
}
