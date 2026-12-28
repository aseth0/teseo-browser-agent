// A script tool that runs in the background (CustomTool background): its call is confirmed every time, with
// when the chat goes on by itself, answers at once with an id, and the script goes on where it is hosted
// (ToolContext startJob, background/scripts), with limits of its own. Where nothing hosts it (an agent asked by
// another, another tool), it runs in the turn, as any script (`inTurn`).
import { argsWithEdits, argumentDetails } from '../../core/argument-details';
import { cutAndKeep } from '../../core/kept-results';
import { limit, wrappedResultMax } from '../../core/limits';
import { stripMarks, text } from '../../core/model-texts';
import { toWireName } from '../../core/tool-registry';
import type { BackgroundJob, BackgroundJobRun, Tool } from '../../core/types';
import { hostOf, isObject, plural } from '../../core/util';
import { SCRIPT_WAKES } from '../../script/runs';
import { fields, optFinite } from '../define';
import { neutralizeSecrets } from '../secrets';
import { scriptAnswer, scriptInput, scriptTimeMs, type ScriptRunner } from './script-tool';
import type { CustomTool } from './types';

type Wake = BackgroundJob['wake'];
const WAKE_MINUTES = 10;
const AFTER: Record<Wake, (minutes: number) => string> = {
  end: () => text('watch.after_continue'),
  step: () => text('script.after_step'),
  interval: (minutes) => text('watch.after_interval', { minutes: String(minutes) }),
  call: () => text('script.after_call'),
  never: () => text('script.after_never'),
};
const WAKE_PROPERTIES = {
  wake: {
    type: 'string',
    enum: [...SCRIPT_WAKES],
    description: 'When this conversation goes on by itself: "end" (default), "step", "interval" (every wakeMinutes, if there is news), "call" (only when the script calls wake(), and once it ends) or "never". Each one is a turn: use "step" only when each step matters.',
  },
  wakeMinutes: { type: 'number', description: `Minutes between wakes, with wake "interval". Defaults to ${WAKE_MINUTES}` },
};

export function backgroundScript(custom: CustomTool, inTurn: Tool, runner: ScriptRunner): Tool {
  const own = isObject(inTurn.inputSchema.properties) ? inTurn.inputSchema.properties : {};
  // A parameter of its own by one of those names is its own.
  const takesWake = !('wake' in own || 'wakeMinutes' in own);
  const inputSchema: Tool['inputSchema'] = takesWake ? { ...inTurn.inputSchema, type: 'object', properties: { ...own, ...WAKE_PROPERTIES } } : inTurn.inputSchema;
  const wakeOf = (args: unknown): { wake: Wake; minutes: number } => {
    const a = takesWake ? fields(args) : {};
    return { wake: SCRIPT_WAKES.find((w) => w === a.wake) ?? 'end', minutes: Math.max(1, optFinite(a.wakeMinutes) ?? WAKE_MINUTES) };
  };
  // The arguments with when it wakes the chat, said or not: the card shows it, to change it before allowing.
  const withWake = (args: unknown) => {
    if (!takesWake) return fields(args);
    const { wake, minutes } = wakeOf(args);
    return { ...fields(args), wake, ...(wake === 'interval' && { wakeMinutes: minutes }) };
  };
  return {
    ...inTurn,
    inputSchema,
    alwaysAsk: true,
    describe: async (args, ctx) => {
      const { wake } = wakeOf(args);
      const card = await inTurn.describe!(args, ctx);
      const said = new Set(Object.keys(fields(args)));
      return {
        ...card,
        summary: `${card.summary} in the background`,
        details: [
          ...argumentDetails(withWake(args), inputSchema),
          ...(card.details ?? []).filter((d) => !said.has(d.label)),
          { label: 'For', value: `up to ${plural(Math.round(scriptTimeMs(custom) / 60_000), 'minute')}` },
          ...(wake === 'step' || wake === 'interval' || wake === 'call' ? [{ label: 'cost', value: 'Each time it wakes the chat is a turn of the model' }] : []),
        ],
      };
    },
    withEdits: async (args, edits) => argsWithEdits(inputSchema, withWake(args), edits),
    run: async (args, ctx) => {
      if (!ctx.startJob || !ctx.callTool) return inTurn.run(args, ctx);
      const { wake, minutes } = wakeOf(args);
      const input = neutralizeSecrets(scriptInput(custom, args)); // the model's values cannot name a saved value
      const id = await ctx.startJob({
        tool: custom.name,
        args: input,
        ...(ctx.callId !== undefined && { callId: ctx.callId }),
        wake,
        ...(wake === 'interval' && { wakeMinutes: minutes }),
        ...(custom.script && { code: custom.script }),
        ...(custom.uses?.length && { uses: custom.uses }),
        ...(hostOf(custom.http?.url) && { site: hostOf(custom.http?.url) }),
        timeMs: scriptTimeMs(custom),
        run: async (at) => {
          const made = await runner(custom.http!, custom.script ?? '', input, at.signal, custom.uses?.length ? stepsOf(custom, at) : undefined, scriptTimeMs(custom), {
            progress: at,
            waited: at.waited,
            maxRequests: limit('backgroundScriptCalls'),
          });
          return made.value === null ? undefined : cutAndKeep(scriptAnswer(made.value), 'toolResult', { conversationId: ctx.conversationId, source: custom.name, max: wrappedResultMax(ctx) });
        },
      });
      return { type: 'text', text: text('result.script_started', { tool: custom.name, id, after: AFTER[wake](minutes) }) };
    },
  };
}

// Its tool(): only for the tools in its uses, each asked as the model's call would be.
function stepsOf(custom: CustomTool, at: BackgroundJobRun) {
  const uses = new Set(custom.uses?.map(toWireName));
  return {
    maxSteps: limit('backgroundScriptCalls'),
    timeMs: scriptTimeMs(custom),
    note: () => {}, // its log takes it (progress)
    tool: async (name: string, args: unknown) => {
      if (!uses.has(toWireName(name))) throw new Error(`"${name}" is not among the tools this script calls (its uses: ${custom.uses!.join(', ')}).`);
      const answer = await at.callTool(name, args);
      return { ok: !answer.isError, text: stripMarks(answer.content), ...(answer.data !== undefined && { data: answer.data }) };
    },
  };
}
