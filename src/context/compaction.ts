// Compaction (Settings → Compaction): the conversation so far goes to the model as a summary a model
// writes of it, in its place; not summarized (summaries off, or the request failed), with its page blocks,
// tool results, screenshots, long call arguments and attached site skills and memory left out, and the
// model's long replies cut. The same from the meter, on its own at the threshold (before a message or
// between the steps of a turn) and when the model calls chat.compact.
// It is kept in the history, on the last message it covers (Message.compaction, `through`; one made
// before that existed: on the first message it leaves whole), so that what goes before it is the same on
// every request from then on (the server's prompt cache breaks once); the history itself keeps every
// turn whole, for the chat and the saved conversation.
import { text } from '../core/model-texts';
import { answerToolCalls } from '../core/messages';
import { fragmentShown } from '../core/repetition';
import type { CompactionParts } from '../core/compaction-parts';
import type { Compaction, Message, Part } from '../core/types';
import type { CompactionSettings } from '../storage/settings-types';
import { toWireName } from '../core/tool-registry';
import { callNames, splitAttached, startsTurn, turnsBefore } from '../core/turns';
import { latestPlan, planDone } from '../tools/user/shapes';
import { corrected, messagesTokens } from './budget';
import { dedupeContext, dedupeNow, pagesLeftOut } from './dedupe';
import { planStepLines } from './plan-reminder';
import { COMPACTION_CONTINUE_SOURCE, COMPACTION_PLAN_SOURCE, SKILL_MENTION_SOURCE } from './sources';
import { kTokens, numberText } from '../core/util';

// Now in core/turns (a leaf); still exported from here for the modules that took them from here.
export { callNames, splitAttached, startsTurn };

// defaultWindow: the window counted on when the model's is unknown (Settings → Compaction); 0: none.
export const COMPACTION_DEFAULTS = { auto: true, threshold: 80, summarize: true, maxWords: 1500, defaultWindow: 72000 } as const;
export const ALL_PARTS: CompactionParts = { pages: true, toolResults: true, screenshots: true, replies: true, toolArgs: true, attached: true };
export const KEEP_CHARS = 400; // a page block, tool result, call's arguments or attached block this short is kept
export const KEEP_FAILED_ARGS = 6000; // the arguments of a call that failed are kept up to this, while its tool has not worked since
// and in all, the latest first: about two such calls at most (~3k tokens), as many as needed when short;
// an older attempt the model already changed matters less than the latest.
export const KEEP_FAILED_TOTAL = 12000;
const REPLY_HEAD = 1000; // of a long reply of the model's, what is kept
const REPLY_CHARS = 1400; // a reply this short is kept whole

// In the middle of a turn, compaction on its own waits until the window is nearly full (a last resort: the turn
// would not fit otherwise); the threshold of Settings → Compaction is for before a message. A higher one stays.
export const MID_TURN_THRESHOLD = 95;
export const midTurnThreshold = (threshold: number) => Math.max(threshold, MID_TURN_THRESHOLD);

export const compactionOf = (s: CompactionSettings | undefined) => ({ ...COMPACTION_DEFAULTS, ...s, trim: { ...ALL_PARTS, ...s?.trim } });

// The window compaction on its own counts on: the model's, else the one set for an unknown window
// (none when that is 0: then it does not compact on its own).
export const compactionWindow = (known: number | undefined, cfg: ReturnType<typeof compactionOf>) => known || (cfg.defaultWindow > 0 ? cfg.defaultWindow : undefined);

const note = (what: string, chars: number) => text('compaction.trimmed', { what, chars: numberText(chars) });

// How a note names a call's result.
export const resultWhat = (name: string | undefined) => `the result of ${name ? toWireName(name) : 'a tool'}`;

// The calls whose arguments compaction keeps (trimMessages): those that failed with no later call to the
// same tool that worked, as the model is still getting that call right and needs what it sent to see
// what to change. Judged over the whole `history`, as a later success may be outside what is trimmed;
// each at most KEEP_FAILED_ARGS long, the latest first, up to KEEP_FAILED_TOTAL in all.
export function failedArgsKept(history: Message[]): Set<string> {
  const names = callNames(history);
  const sizes = new Map(history.flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_call' ? [[p.id, JSON.stringify(p.args ?? {}).length] as const] : []))));
  const open = new Map<string, string[]>(); // by tool: its failed calls since it last worked
  for (const m of history)
    for (const p of m.parts)
      if (p.type === 'tool_result') {
        const tool = toWireName(names.get(p.toolCallId) ?? '');
        if (p.isError) open.set(tool, [...(open.get(tool) ?? []), p.toolCallId]);
        else open.delete(tool);
      }
  const order = new Map([...names.keys()].map((id, i) => [id, i]));
  const latestFirst = [...open.values()].flat().sort((a, b) => (order.get(b) ?? 0) - (order.get(a) ?? 0));
  const kept = new Set<string>();
  let total = 0;
  for (const id of latestFirst) {
    const size = sizes.get(id) ?? 0;
    if (size > KEEP_FAILED_ARGS || total + size > KEEP_FAILED_TOTAL) continue;
    kept.add(id);
    total += size;
  }
  return kept;
}

// The messages with what `parts` says left out, each with a note of what it was. `failed`: the calls
// whose arguments stay (failedArgsKept), of the whole history when `messages` is only part of it.
export function trimMessages(messages: Message[], parts: CompactionParts, failed = failedArgsKept(messages)): Message[] {
  const names = callNames(messages);
  const trim = (p: Part, role: Message['role']): Part => {
    if (p.type === 'text' && p.context === 'page' && parts.pages && p.text.length > KEEP_CHARS) return { ...p, text: note('page content', p.text.length) };
    // Site skills and memory: what goes once per conversation goes again with your next message while it
    // applies, as it is judged on what the model still sees whole (seenWhole).
    if (p.type === 'text' && (p.context === 'skill' || p.context === 'memory') && parts.attached && p.text.length > KEEP_CHARS) return { ...p, text: note(attachedWhat(p), p.text.length) };
    if (p.type === 'text' && !p.context && role === 'assistant' && parts.replies && p.text.length > REPLY_CHARS) {
      return { ...p, text: `${p.text.slice(0, REPLY_HEAD)}\n${note('the rest of this reply', p.text.length - REPLY_HEAD)}` };
    }
    if (p.type === 'tool_call' && parts.toolArgs) {
      const args = JSON.stringify(p.args ?? {}).length;
      if (failed.has(p.id)) return p;
      return args > KEEP_CHARS ? { ...p, args: { left_out: note('the arguments of this call', args) } } : p;
    }
    // Your images go with the screenshots.
    if (p.type === 'image' && p.data && parts.screenshots) return { type: 'text', context: 'page', text: note('an image', p.data.length) };
    if (p.type !== 'tool_result') return p;
    const shots = parts.screenshots ? (p.images ?? []) : [];
    // What went after it between the model's steps (memory, bookmarks) stays, as with a message: only
    // the tool's own result is cut.
    const { own, after } = splitAttached(p);
    const long = parts.toolResults && own.length > KEEP_CHARS;
    if (!shots.length && !long) return p;
    const content = long ? note(resultWhat(names.get(p.toolCallId)), own.length) + after : p.content;
    if (!shots.length) return { ...p, content };
    // A screenshot's size is that of the image as it is sent (base64).
    const { images: _images, ...rest } = p;
    return { ...rest, content: [content, ...shots.map((i) => note('a screenshot', i.data.length))].join('\n') };
  };
  return messages.map((m) => ({ ...m, parts: m.parts.map((p) => trim(p, m.role)) }));
}

const attachedWhat = (p: Extract<Part, { type: 'text' }>) =>
  p.context === 'memory' ? 'memory items'
  : p.source?.startsWith(SKILL_MENTION_SOURCE) ? `the skill ${p.source.slice(SKILL_MENTION_SOURCE.length)}`
  : p.source ? `the site skill ${p.source}` : 'a site skill';

const isSummaryPart = (p: Part) => p.type === 'text' && p.context === 'summary' && p.source === 'compaction';
// The summary in the conversation's place; `hidden` (a compaction of everything so far): then that those
// turns are not shown, in the same part, so that it always goes with it.
const summaryPart = (turns: number, summary: string, hidden = false): Part => ({
  type: 'text', context: 'summary', source: 'compaction',
  text: text('compaction.summary', { turns: String(turns), summary }) + (hidden ? `\n${text('compaction.hidden', { turns: String(turns) })}` : ''),
});
const continuePart = (): Part => ({ type: 'text', context: 'summary', source: COMPACTION_CONTINUE_SOURCE, text: text('compaction.continue') });

// The latest plan, with steps to do, when what goes to the model (`out`) no longer has it: from the
// whole history, so it holds through every compaction. On the message the last summary is on (else the
// last compaction's).
function withPlanKept(out: Message[], history: Message[]): Message[] {
  const plan = latestPlan(history);
  if (!plan || plan.dismissed || planDone(plan.steps) || latestPlan(out)?.id === plan.id) return out;
  const summary = out.findLastIndex((m) => m.parts.some(isSummaryPart));
  const at = summary >= 0 ? summary : out.findLastIndex((m) => m.compaction);
  if (at < 0) return out;
  const part: Part = { type: 'text', context: 'summary', source: COMPACTION_PLAN_SOURCE, text: text('compaction.plan', { plan_steps: planStepLines(plan.steps) }) };
  const [first, ...rest] = out[at]!.parts;
  const parts = first?.type === 'text' && first.context === 'summary' ? [first, part, ...rest] : [part, ...out[at]!.parts];
  return out.map((m, i) => (i === at ? { ...m, parts } : m));
}

// The messages as they go to the model. A compaction of everything so far (`through`): its summary in
// their place, on your next message, or during a turn (no message of yours after it) as a message of
// its own that says to go on; not summarized, the messages trimmed. One made before that existed: the
// turns before it trimmed, or its summary in their place (with the message it is on). The later
// messages as they are; the plan they took, if any.
// `failed`: as trimMessages, of the whole history when `messages` is only its start.
export function compactedView(messages: Message[], failed = failedArgsKept(messages)): { messages: Message[]; summarized: boolean } {
  if (!messages.some((m) => m.compaction)) return { messages, summarized: false };
  let out: Message[] = [];
  let summarized = false;
  // The messages a compaction keeps but trims too (its `inner`): from where, how many, what.
  let inner: { from: number; count: number; parts: CompactionParts } | undefined;
  const trimInner = () => {
    if (!inner) return;
    const { from, count, parts } = inner;
    const trimmed = trimMessages(out, parts, failed); // all of them, for the tools' names
    out = out.map((m, j) => (j >= from && j < from + count ? trimmed[j]! : m));
    inner = undefined;
  };
  let carried: Part | undefined; // a summary of everything so far, for your next message
  for (const [i, m] of messages.entries()) {
    const c = m.compaction;
    if (!c?.through) {
      const head = carried;
      carried = undefined;
      const here: Message = head ? { ...m, parts: [head, ...m.parts] } : m;
      if (!c) {
        out.push(here);
        continue;
      }
      trimInner();
      if (c.summary) {
        out = [{ ...here, parts: [summaryPart(c.turns, c.summary), ...here.parts] }];
        summarized = true;
      } else out = [...trimMessages(out, c.trimmed, failed), here];
      if (c.inner) inner = { from: out.length - 1, count: c.inner, parts: c.trimmed };
      continue;
    }
    trimInner();
    if (!c.summary) {
      out = trimMessages([...out, ...(carried ? [{ role: 'user' as const, parts: [carried] }] : []), m], c.trimmed, failed);
      carried = undefined;
      continue;
    }
    summarized = true;
    const part = summaryPart(c.turns, c.summary, true);
    const next = messages[i + 1];
    out = [];
    if (next?.role === 'user') carried = part;
    else {
      carried = undefined;
      // During a turn (on its step's results, the model's answer to come): to go on with the task.
      out.push({ role: 'user', parts: (next ? true : m.role === 'tool') ? [part, continuePart()] : [part] });
    }
  }
  trimInner();
  return { messages: withPlanKept(out, messages), summarized };
}

// What the model still sees whole of what was attached, for what goes once per conversation (site
// skills, memory, auto-attach): the messages compacted, without the context parts compaction trimmed
// (a summary leaves out every message before it). The parts it leaves whole are the stored ones, so a
// part not among them was trimmed. What went after a tool's result stays, as compaction keeps it.
export function seenWhole(history: Message[]): Message[] {
  const { messages } = compactedView(history);
  if (messages === history) return history;
  const stored = new Set(history.flatMap((m) => m.parts));
  return messages.map((m) => ({ ...m, parts: m.parts.filter((p) => p.type !== 'text' || !p.context || stored.has(p)) }));
}

// The request as the model gets it, for the provider and the estimates alike: the messages
// compacted (compactedView), what they repeat of what the model still sees whole as notes
// (context/dedupe), the system prompt saying what a summary is once there is one, and
// before your message after a turn you stopped, a note that it was stopped (or interrupted by it). Tool
// calls left without results (core/messages answerToolCalls) get one.
export function modelView(system: string | undefined, history: Message[]): { system?: string; messages: Message[] } {
  const compacted = compactedView(answerToolCalls(history));
  const { summarized } = compacted;
  // What the model still sees whole earlier goes again as a note (Settings → Compaction → Don't resend).
  // Page reading off for your latest message: the pages attached before go as a note each.
  const messages = dedupeContext(pagesLeftOut(compacted.messages), dedupeNow());
  return {
    system: summarized ? [system, text('system.compaction')].filter(Boolean).join('\n\n') : system,
    messages: messages.some((m) => m.stopped || m.cut) ? messages.map((m, i) => (m.role === 'user' ? afterCut(m, messages[i - 1]) : m)) : messages,
  };
}

// Your message after a turn you stopped, or one cut as the model kept repeating itself: the model is told first.
function afterCut(m: Message, before: Message | undefined): Message {
  const note = before?.stopped ? text(stoppedNote(before)) : before?.cut ? text('user.repetition_cut', { fragment: fragmentShown(before.cut) }) : undefined;
  return note ? { ...m, parts: [{ type: 'text', text: `${note}\n` }, ...m.parts] } : m;
}

// The note after a turn you stopped: with Stop, or by sending a message at once.
export const stoppedNote = (m: Message) => (m.interrupted ? 'user.interrupted' : 'user.stopped');


// The turns before `at` as they go now, trimmed: what they weigh before and after, and how many turns.
export function trimmedAt(history: Message[], at: number, parts: CompactionParts) {
  const failed = failedArgsKept(history);
  const before = compactedView(history.slice(0, at), failed).messages;
  const trimmed = trimMessages(before, parts, failed);
  const turns = turnsBefore(history, at);
  return { before, trimmed, turns, tokensBefore: messagesTokens(before), tokensAfter: messagesTokens(trimmed) };
}

// Of a tool result, what the model that summarizes reads: its start (the note of a result left out
// would tell it nothing of what the tool returned, which the summary is asked to keep).
export const SUMMARY_RESULT_CHARS = 2000;

// The turns before `at` as the model that summarizes them reads them: trimmed as `parts` says, but with
// the model's replies whole and each tool result's start (SUMMARY_RESULT_CHARS; what went after it
// between the steps stays). `earlier`: the summary a compaction before this one left, apart, so that a
// transcript cut for length (its oldest part goes) never loses it.
export function summaryInput(history: Message[], at: number, parts: CompactionParts): { earlier: Message[]; messages: Message[] } {
  const { trimmed } = trimmedAt(history, at, { ...parts, replies: false, toolResults: false });
  const clipped = trimmed.map((m) => ({
    ...m,
    parts: m.parts.filter((p) => !(p.type === 'text' && p.source === COMPACTION_CONTINUE_SOURCE)).map((p): Part => {
      if (p.type !== 'tool_result') return p;
      const { own, after } = splitAttached(p);
      return own.length > SUMMARY_RESULT_CHARS ? { ...p, content: own.slice(0, SUMMARY_RESULT_CHARS) + text('result.truncated') + after } : p;
    }),
  }));
  const summary = clipped[0]?.parts.find(isSummaryPart);
  if (!summary) return { earlier: [], messages: clipped };
  const [first, ...rest] = clipped;
  return { earlier: [{ role: 'user', parts: [summary] }], messages: [{ ...first!, parts: first!.parts.filter((p) => p !== summary) }, ...rest] };
}

// The history with the compaction on the message at `at`.
export const withCompaction = (history: Message[], at: number, compaction: Compaction) => history.map((m, i) => (i === at ? { ...m, compaction } : m));

// What a compaction would leave, and where that puts the context against its target.
interface CompactionStep {
  at: number; // the message it goes on: the last one
  turns: number;
  summarize: boolean; // a model is to summarize the conversation
  before: number; // tokens of the conversation's messages now
  after: number; // and after it (a summary of maxWords, while there is none)
  short?: Compaction['short'];
}

// How to compact: everything so far, summarized (when Summarize is on and a model can do it), else
// trimmed. None when there is nothing since the last compaction, or when trimming would save nothing.
// `used`: the context's tokens now (reported, else estimated), so that what the messages do not
// account for (the system prompt and the tools) counts as fixed; `window`: the model's, for how far from
// the target (half the threshold) it leaves the context.
export function compactionStep(
  history: Message[],
  cfg: ReturnType<typeof compactionOf>,
  ctx: { used: number; window?: number; canSummarize: boolean; ratio?: number },
): CompactionStep | undefined {
  const at = history.length - 1;
  if (at < 0 || history[at]!.compaction?.through) return undefined;
  // Estimated, as corrected for the model (context/token-ratio): `used` is what its server reported.
  const tokensOf = (ms: Message[]) => corrected(messagesTokens(ms), ctx.ratio);
  const before = tokensOf(compactedView(history).messages);
  const fixed = Math.max(0, ctx.used - before);
  const summarize = cfg.summarize && ctx.canSummarize;
  const turns = turnsBefore(history, history.length);
  const compaction: Compaction = { at: 0, turns, trimmed: cfg.trim, through: true, before, after: 0, ...(summarize && { summary: 'word '.repeat(cfg.maxWords).trim() }) };
  const after = tokensOf(compactedView(withCompaction(history, at, compaction)).messages);
  // Trimming that saves nothing is none: it would only put a compaction in the history with nothing to show for it.
  if (!summarize && after >= before) return undefined;
  return { at, turns, summarize, before, after, ...(ctx.window ? shortOf(fixed + after, (ctx.window * cfg.threshold) / 200, fixed, ctx.window) : {}) };
}

// Where a compaction left the context, when that is over its target: in % of the window.
export const shortOf = (total: number, target: number, fixed: number, window: number) =>
  total > target ? { short: { percent: Math.round((total / window) * 100), target: Math.round((target / window) * 100), fixed: Math.round((fixed / window) * 100) } } : {};

// What Compact now tells of the part of the context compaction cannot shorten (the system prompt and the
// tools' definitions, `fixed`), against all of it (`used`): its share, and past FIXED_ADVISED of it,
// what makes room instead. Empty when unknown, and with `onlyAdvised` under FIXED_ADVISED.
const FIXED_ADVISED = 0.3;
export function fixedNote(fixed: { system: number; tools: number } | undefined, used: number, onlyAdvised = false): string {
  if (!fixed || !(used > 0)) return '';
  const share = Math.min(1, (fixed.system + fixed.tools) / used);
  if (onlyAdvised && share < FIXED_ADVISED) return '';
  const what = `${Math.round(share * 100)}% of the context is the system prompt and the tools (system ${kTokens(fixed.system)}, tools ${kTokens(fixed.tools)}), which compaction cannot shorten`;
  return share >= FIXED_ADVISED ? `${what}: turn off MCP servers or tools, or set servers to their tools on demand (Settings → MCP servers).` : `${what}.`;
}

// What Compact now says when it compacted nothing: why, and what the fixed part weighs.
export function nothingToCompactNote(fixed: string): string {
  return ['Nothing to compact: nothing was said since the last compaction, or what there is is already short.', fixed].filter(Boolean).join(' ');
}

// What Compact now says once it compacted: the conversation's tokens before and after, and that the meter
// (the last call's) shows it from the next request.
export function compactedNote(what: string, before: number, after: number, fixed: string): string {
  return [`Compacted ${what}: the conversation from about ${kTokens(before)} to ${kTokens(after)} tokens. The context meter shows it after the next request.`, fixed].filter(Boolean).join(' ');
}

// The conversation's messages' tokens once compacted so.
export const compactedTokens = (history: Message[], at: number, compaction: Compaction) => messagesTokens(compactedView(withCompaction(history, at, compaction)).messages);

// The model's chat.compact call in the latest turn, finished and not stopped (one waiting at the step
// limit goes on with the same turn), with no compaction made after it (the run makes it as the step
// ends; this is for one it could not make): the side panel compacts with its instructions (the last
// call's). None: nothing to compact for.
export const COMPACT_TOOL_NAME = 'chat.compact';
const COMPACT_TOOL = toWireName(COMPACT_TOOL_NAME);
const instructionsOf = (args: unknown): { instructions?: string } => {
  const { instructions } = (args ?? {}) as { instructions?: unknown };
  const given = typeof instructions === 'string' ? instructions.trim() : '';
  return given ? { instructions: given } : {};
};

// The model's chat.compact call in the step that just ended (`messages` end with its results), when it
// worked: the run compacts before the next request (core/agent-loop LoopContext.compact).
export function compactAsked(messages: Message[]): { instructions?: string } | undefined {
  const results = messages.at(-1);
  const step = messages.at(-2);
  if (results?.role !== 'tool' || step?.role !== 'assistant') return undefined;
  const failed = new Set(results.parts.flatMap((p) => (p.type === 'tool_result' && p.isError ? [p.toolCallId] : [])));
  const call = step.parts.findLast((p) => p.type === 'tool_call' && toWireName(p.name) === COMPACT_TOOL && !failed.has(p.id));
  return call?.type === 'tool_call' ? instructionsOf(call.args) : undefined;
}
export function compactCall(history: Message[]): { instructions?: string } | undefined {
  const last = history.at(-1);
  if (!last || last.role !== 'assistant' || last.stopped || last.parts.some((p) => p.type === 'tool_call')) return undefined;
  const start = history.findLastIndex(startsTurn);
  const failed = new Set(history.slice(Math.max(0, start)).flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_result' && p.isError ? [p.toolCallId] : []))));
  for (let i = history.length - 1; i > start; i--) {
    const call = history[i]!.parts.findLast((p) => p.type === 'tool_call' && toWireName(p.name) === COMPACT_TOOL && !failed.has(p.id));
    if (call?.type !== 'tool_call') continue;
    if (history.some((m) => (m.compaction?.ranAfter ?? 0) > i)) return undefined;
    return instructionsOf(call.args);
  }
  return undefined;
}
