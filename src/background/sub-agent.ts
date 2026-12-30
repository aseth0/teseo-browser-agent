// A sub-agent's run, for agent.ask: its own model (else its caller's), the task as its only
// message, no page block, a background tab of its own for the browser tools. The panel sees it as it
// goes; the caller gets only its final answer, and the whole run is kept with the call for the user (trace).
import { lastAnswer } from '../agents/ask';
import { agentLabel, agentOffers, type AgentProfile } from '../agents/profiles';
import { browserWith, DEFAULT_AGENT_ID, DEFAULT_AGENT_NAME, isEmptyAgent } from '../agents/builtins';
import { excludedTools } from '../context/request';
import { messageTimeItem } from '../context/date-time';
import { appendContext } from '../core/messages';
import { runAgentLoop, type LoopEvent } from '../core/agent-loop';
import { withOnDemand } from '../tools/load';
import { markValue, text } from '../core/model-texts';
import { callPhaseId, type PhaseRecorder } from '../core/phases';
import { fragmentShown } from '../core/repetition';
import type { Message, Tool, ToolResult } from '../core/types';
import { providerAccess } from '../page/access';
import { closeBackgroundTab, createBackgroundTab, LOAD_TIMEOUT_MS } from '../page/background-tab';
import { waitForLoad } from '../page/bridge';
import { reachOrAsk } from '../providers/provider-access';
import { learnFrom, loopOptions, prepareAgent, targetFor, type RunScope, type SubAgentRun } from './run-setup';
import { tabHolds } from '../watches/tab-holds';
import { urlOfTab } from './tabs';

// The page a sub-agent's own tab starts on: the user's, when it is a web page; none: blank.
export async function ownTabStart(run: RunScope): Promise<string | undefined> {
  const at = await urlOfTab(run.msg.tabId);
  return at && /^https?:\/\//i.test(at) ? at : undefined;
}

// A sub-agent's own tab, in the background (page/background-tab): what it opens and does there
// leaves the user's tab alone. It starts on the user's page, loaded again (not a web page: blank).
export async function openOwnTab(run: RunScope): Promise<number> {
  const url = (await ownTabStart(run)) ?? 'about:blank';
  const tabId = await createBackgroundTab(url, { web: run.settings.webSearch, agentTab: run.msg.tabId });
  tabHolds.openedForRun(tabId); // closed by a worker that starts again, should this one die meanwhile
  if (url !== 'about:blank') await waitForLoad(tabId, LOAD_TIMEOUT_MS);
  return tabId;
}

// Who a sub-agent runs as: the agent asked (Browser: with what is switched on now), its provider and
// model (its own, else its caller's), and its setup. Or why it cannot run.
export interface SubAgentAs {
  sub: AgentProfile;
  label: string;
  target: SubAgentRun['callerTarget'];
  setup: ReturnType<typeof prepareAgent>;
}
export async function subAgentOf(run: RunScope, asked: AgentProfile, depth: number, callerTarget: SubAgentRun['callerTarget']): Promise<SubAgentAs | { error: string }> {
  const { settings, all, agents } = run;
  // Browser, asked: with the tools, skills and site templates switched on now.
  const sub = asked.id === DEFAULT_AGENT_ID ? browserWith(settings, agentOffers(undefined, all.list(), agents).map((t) => t.name), run.allSkills, run.allTemplates) : asked;
  const { model } = sub;
  const ownCfg = model ? settings.providers.find((p) => p.id === sub.providerId) : undefined;
  // Its own model's window; the caller's when it runs on the caller's model.
  const target = model && ownCfg ? await targetFor(settings, ownCfg, model) : callerTarget;
  if (!(await reachOrAsk(target.cfg, run.askAccess))) {
    return { error: `The agent "${sub.name}" could not run: no access to its provider's site, ${providerAccess(target.cfg).site}.` };
  }
  return { sub, label: agentLabel(sub), target, setup: prepareAgent(run, sub, depth, target) };
}

// A message it is given, ending with when (Settings → About you → Date & time), as your messages do; not
// for EmptyAgent, which gets it alone.
export function givenMessage(as: SubAgentAs, given: Message): Message {
  const stamp = isEmptyAgent(as.sub) ? undefined : messageTimeItem(Date.now(), as.setup.seen.dateTime);
  // Its agent, as the chat's messages have theirs (Message.agent; none: Browser).
  const own: Message = as.sub.id === DEFAULT_AGENT_ID || isEmptyAgent(as.sub) ? given : { ...given, agent: as.sub.id };
  return stamp ? appendContext([own], [stamp])[0]! : own;
}

// Whether it works on a tab of its own: with browser tools.
export const needsOwnTab = (as: SubAgentAs) => as.setup.registry.list().some((t) => t.source === 'browser');

// Its own tab, opened by the first call that needs one, not when it starts: one that only thinks, or
// asks a server, opens none. `id`: the tab once open. `kept`: it stays open when its agent ends, as the
// agent asked (browser.navigate's keep_tab); from then on it is not one a worker that starts again closes.
// `blank`: whether it would start with no page, which only a call that takes it somewhere opens (tabForOwn).
export interface OwnTab {
  id: number | undefined;
  kept: boolean;
  keep: (on: boolean) => void;
  open: () => Promise<number>;
  blank: () => boolean | Promise<boolean>;
}
export function ownTabOf(open: () => Promise<number>, blank: OwnTab['blank']): OwnTab {
  let opening: Promise<number> | undefined;
  const own: OwnTab = {
    id: undefined,
    kept: false,
    keep: (on) => {
      if (own.id === undefined || on === own.kept) return;
      own.kept = on;
      if (on) tabHolds.closedForRun(own.id);
      else tabHolds.openedForRun(own.id);
    },
    blank,
    open: async () => {
      if (own.id !== undefined) return own.id;
      opening ??= open().finally(() => (opening = undefined));
      return (own.id = await opening);
    },
  };
  return own;
}

// The tools that work on no page: their calls open no tab. Those that talk to the user (a question, a plan,
// speech) are among them, but for the one that has the user pick an element of the page.
const NO_PAGE = new Set<Tool['source']>(['mcp', 'memory', 'history', 'agent', 'skill', 'template', 'web', 'custom', 'user', 'speech']);
const ON_A_PAGE = new Set(['user.pick_element']);
// Listed with the browser's, yet on no page of the run's: what the conversation kept (a cut result read on, the
// session's references), and the tabs there are (listed, or one of them brought to the front).
const OFF_ANY_PAGE = (name: string) => name === 'tools.read_more' || name.startsWith('session.') || name === 'browser.list_tabs' || name === 'browser.watch_log' || name === 'browser.switch_to_tab';
export const opensTab = (tool: Pick<Tool, 'source' | 'name'>) => ON_A_PAGE.has(tool.name) || (!NO_PAGE.has(tool.source) && !OFF_ANY_PAGE(tool.name));
// The tab a call runs on: the run's own, opened by the first call that needs one; one judged by where it goes
// (tabOnceAllowed) opens it only once allowed, so a question to the user leaves no blank tab behind. Where the
// tab would start blank, only such a call opens it: a read or an action has no page there to work on, and is
// told so (no tab) rather than given an empty one.
export const tabForOwn = (own: OwnTab) => async (tool: Tool, allowed?: boolean) => {
  if (own.id !== undefined || !opensTab(tool)) return own.id;
  if (tool.tabOnceAllowed) return allowed ? own.open() : undefined;
  return (await own.blank()) ? undefined : own.open();
};

// One turn of it over `history` (which ends with the message it is given), on its own tab if it has one (opened by its first call that needs it):
// each event goes to `onEvent`. How it ended: at its step limit (and the user did not let it go on), or failed.
export async function runSubTurn(run: RunScope, as: SubAgentAs, history: Message[], own: OwnTab | undefined, phases: PhaseRecorder, onEvent: (evt: LoopEvent) => void): Promise<{ stepped: number | false; failed: string | undefined }> {
  const { sub, label, target, setup } = as;
  const { signal } = run;
  const all = [...history];
  let stepped: number | false = false; // the steps it stopped at, out of them
  let failed: string | undefined;
  // The page's own tools (WebMCP) are those of its tab (from the first refresh), not the user's.
  const base = loopOptions(run, sub, setup, target, excludedTools(setup.seen, setup.skills), 'sub-agent', own && { get tabId() { return own.id; }, listedUrl: undefined, later: true });
  const registry = !own ? base.tools.registry : base.tools.registry.without(base.tools.registry.list().filter((t) => t.source === 'webmcp').map((t) => t.name));
  const tabFor = own && tabForOwn(own);
  const context = own ? { ...base.tools.context, keepTab: own.keep } : base.tools.context;
  const options = { ...base, tools: { ...base.tools, registry, context, ...(tabFor && { tabFor }) }, hooks: { ...base.hooks, phases } };
  // Groups offered once it loads them (prepareAgent): the tools that create things for Browser, as for
  // Default, and the servers' set so.
  const { groups } = setup;
  const learn = learnFrom(target);
  // Out of steps, the user may let it go on: its run so far ends with tool results, so running it
  // again continues it, with as many steps again. Asked no (or stopped): it answers as it is.
  for (let more = true; more; ) {
    const now = [...all];
    stepped = false;
    for await (const evt of runAgentLoop(now, withOnDemand(options, now, [], groups), signal)) {
      onEvent(evt);
      learn(evt);
      if (evt.type === 'message') all.push(evt.message);
      else if (evt.type === 'step-limit') stepped = evt.steps;
      else if (evt.type === 'error') failed = evt.error;
    }
    const steps = stepped;
    more = steps !== false && !failed && (await run.questions.ask<boolean>((id) => ({ type: 'more-steps', id, agent: label, steps }), false, signal)) === true;
  }
  return { stepped, failed };
}

export async function runSubAgent(run: RunScope, { asked, caller, task, callId, depth, callerTarget }: SubAgentRun): Promise<ToolResult> {
  const { send } = run;
  const as = await subAgentOf(run, asked, depth, callerTarget);
  if ('error' in as) return { type: 'text', text: as.error, isError: true };
  const { sub, label, target } = as;
  // Its phases go under the call that asked it, which then says what it did.
  const parent = callId === undefined ? undefined : callPhaseId(callId);
  const phases = run.phases.under(parent);
  const task0 = givenMessage(as, { role: 'user', parts: [{ type: 'text', text: text('agent.task', { caller: caller?.name ?? DEFAULT_AGENT_NAME, task }) }] });
  const messages: Message[] = [];
  // With browser tools, its own tab, opened once it uses one and closed once it is done, unless it asked to keep it.
  const own = needsOwnTab(as) ? ownTabOf(() => phases.time({ kind: 'setup', label: 'Opening its own tab' }, () => openOwnTab(run), () => ''), async () => !(await ownTabStart(run))) : undefined;
  let ended: Awaited<ReturnType<typeof runSubTurn>>;
  try {
    ended = await runSubTurn(run, as, [task0], own, phases, (evt) => {
      if (callId) send({ type: 'sub', callId, agent: label, event: evt });
      if (evt.type === 'message') messages.push(evt.message);
    });
  } finally {
    const opened = own?.id;
    if (opened !== undefined && !own?.kept) {
      await closeBackgroundTab(opened);
      tabHolds.closedForRun(opened);
    }
  }
  const { stepped, failed } = ended;
  const trace = { agent: label, messages: [task0, ...messages] };
  if (parent) run.phases.note(parent, `${label} · ${target.model} · ${messages.filter((m) => m.role === 'assistant').length} model calls · ${messages.flatMap((m) => m.parts).filter((p) => p.type === 'tool_call').length} tool calls${failed ? ' · failed' : ''}`);
  if (failed) return { type: 'text', text: `The agent "${sub.name}" failed: ${failed}`, isError: true, trace };
  const cut = messages.findLast((m) => m.cut)?.cut; // as it kept repeating this (core/repetition)
  const answer = [
    lastAnswer(messages) || text('result.agent_no_answer'),
    ...(stepped !== false ? [text('result.agent_step_limit')] : []),
    ...(cut ? [text('result.agent_cut', { fragment: fragmentShown(cut) })] : []),
  ].join('\n');
  return { type: 'text', text: `${text('result.agent_answer', { agent: sub.name, answer: markValue(answer, 'tool') })}\n${toolsNote(messages)}`, trace };
}

// How many tool calls it made, and how many failed: counted here, so the caller can tell an answer
// that says it checked from one that did.
export function toolsNote(messages: Message[]): string {
  const parts = messages.flatMap((m) => m.parts);
  const calls = parts.filter((p) => p.type === 'tool_call').length;
  const failed = String(parts.filter((p) => p.type === 'tool_result' && p.isError).length);
  return calls === 0 ? text('result.agent_no_tools') : calls === 1 ? text('result.agent_tools_one', { failed }) : text('result.agent_tools', { calls: String(calls), failed });
}
