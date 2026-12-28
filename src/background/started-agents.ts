// The agents a chat started in the background (agent.start outside the Agents Panel: the side panel's
// chat, one floating on a page). Its session hosts them, as the Agents Panel's page hosts its rows
// (agents/panel PanelPage): each runs on its own, with a tab of its own, a signal of its own and its
// questions (cards) apart from the turn's, so it goes on while the chat's agent works, answers or waits.
// It is given its task, then what agent.send tells it, one turn each. Its conversation is saved in the
// history as it goes (under the chat's: `startedBy`, and in its project), so the chat shows it and history.read reads it.
// The chat is told how they all are as that changes ('agents'), and when one finished, failed or has
// waited for the user a while without an agent.wait being told ('agent-notice': manager/notices).
// An agent asked (agent.ask) in such a chat is hosted here too, as one more of them: its row, its session, its
// conversation in the history; the call that asked it waits for its answer, and the chat shows its run under it.
// They stop with their chat: its port gone, or another conversation opened in it.
import { lastAnswer } from '../agents/ask';
import { DEFAULT_AGENT_ID } from '../agents/builtins';
import type { AgentProfile } from '../agents/profiles';
import type { PanelPage } from '../agents/panel';
import { callTokens } from '../context/usage';
import { bestEffort, errorText } from '../core/errors';
import { DEFAULT_MAX_STEPS } from '../core/limits';
import { markStopped } from '../core/messages';
import { fragmentShown } from '../core/repetition';
import { markValue, text } from '../core/model-texts';
import { callPhaseId, phaseRecorder } from '../core/phases';
import type { BackgroundToPanel } from '../core/protocol';
import { createQuestions } from '../core/questions';
import type { LoopEvent } from '../core/agent-loop';
import type { AccessRequest, Message, Part, ToolResult, UserReply, UserRequest } from '../core/types';
import { holdConversation } from '../history/held';
import { saveConversation } from '../history/store';
import { GRACE_MS, noticeFor } from '../manager/notices';
import type { PanelMessage, PanelRow, StartedAgent } from '../manager/protocol';
import { isSettled } from '../manager/rows';
import { closeBackgroundTab, createBackgroundTab, LOAD_TIMEOUT_MS } from '../page/background-tab';
import { waitForLoad } from '../page/bridge';
import { historyOn } from '../storage/settings-select';
import { tabHolds } from '../watches/tab-holds';
import type { RunScope, SubAgentRun } from './run-setup';
import { seenTab, tabUrl } from './tabs';
import { givenMessage, needsOwnTab, openOwnTab, ownTabOf, ownTabStart, runSubAgent, runSubTurn, subAgentOf, toolsNote, type OwnTab, type SubAgentAs } from './sub-agent';

const HEARTBEAT_MS = 10_000; // how often the chat is told again while one works: its port stays known alive
// A card shows in the chat itself: its agent is told only once it has waited this long.
export const WAITING_GRACE_MS = 30_000;

type Questions = ReturnType<typeof createQuestions<BackgroundToPanel>>;

interface Job {
  row: string;
  as: SubAgentAs;
  scope: RunScope;
  // To go on after the user stopped its turn (say): what it was started from, and with.
  from: { run: RunScope; agent: AgentProfile; target: SubAgentRun['callerTarget'] };
  // Its turn was stopped (its signal is anew), or the chat ran again since (its settings, agents and tools may
  // have changed): its scope and setup are made anew before its next turn.
  stale: boolean;
  controller: AbortController;
  title: string;
  callId?: string; // the agent.start call that started it: the chat shows its run under it
  own: OwnTab; // its own tab, the same from turn to turn: opened by its first call that needs one
  lastUrl?: string; // the page its tab was at when closed: opened there again if it goes on
  conversation: string;
  keep: boolean; // its conversation goes to the history
  saved: boolean; // and is there
  release: () => void; // its conversation, held while it lives here (history/held)
  createdAt: number;
  messages: Message[];
  pending: (PanelMessage & { parts?: Part[] })[]; // given, not yet read; parts: what the user attached to theirs
  driving: boolean;
  state: 'working' | 'done' | 'failed' | 'stopped';
  asks: { waiting: number }; // its questions waiting for the user
  step: number;
  atLimit: boolean; // its step limit was reached: its steps count anew if it goes on
  lastTool?: string;
  since: number;
  calls: number; // its tool calls so far
  tokens: number; // the input tokens of its model requests so far
  stepAt: number; // when it last did something
  on: 'model' | 'tool'; // what it waits for since
  error?: string;
  // Each time it settles counts once: told by an agent.wait (seen) or by a notice (told).
  settle: { settled: boolean; times: number; seen: number; told: number };
  // Asked (agent.ask), not started: it is not counted among those started, nor told by agent.wait.
  asked?: true;
  // While the call that asked it waits: its run goes to the chat too, under that call.
  under?: { event: (evt: LoopEvent) => void; phases: ReturnType<typeof phaseRecorder> };
  idle: (() => void)[]; // told once it has no turn left to run
}

// What hosts them for one run of the chat's agent: the Agents Panel's tools, and agent.ask.
export interface StartedHost extends PanelPage {
  ask(req: { agent: AgentProfile; message: PanelMessage; callId?: string }): Promise<ToolResult>;
}

export interface StartedAgentsDeps {
  send: (m: BackgroundToPanel) => void; // to the chat, whatever run it is at
  settled?: (id: string) => void; // a question of theirs no longer waits
  changed: () => void; // one started, ended or left: the session stays awake while any works
  askUser: (questions: Questions, send: (m: BackgroundToPanel) => void) => (request: UserRequest, signal?: AbortSignal) => Promise<UserReply>;
}

export type StartedAgents = ReturnType<typeof createStartedAgents>;

export function createStartedAgents({ send, settled, changed, askUser }: StartedAgentsDeps) {
  const jobs = new Map<string, Job>();
  let starting = 0; // being set up: they count for the most a conversation starts
  let owner: string | undefined; // the conversation they were started from
  let beat: ReturnType<typeof setInterval> | undefined;
  // Their questions still waiting, as sent: for a chat that takes the session over (the floating chat's page reloaded).
  const asked = new Map<string, BackgroundToPanel>();
  const questions = createQuestions<BackgroundToPanel>(
    (q) => {
      if ('id' in q && typeof q.id === 'string') asked.set(q.id, q);
      send(q);
    },
    (id) => {
      asked.delete(id);
      settled?.(id);
    },
  );

  const rowOf = (job: Job): PanelRow => {
    const base = { row: job.row, agent: job.as.sub.name, ...(job.saved && { conversation: job.conversation }) };
    if (job.state === 'stopped') return { ...base, state: 'stopped' };
    if (job.asks.waiting > 0) return { ...base, state: 'waiting' };
    if (job.state === 'working') return { ...base, state: 'working', step: job.step, maxSteps: DEFAULT_MAX_STEPS };
    if (job.state === 'failed') return { ...base, state: 'failed' };
    const answer = [lastAnswer(job.messages) || text('result.agent_no_answer'), ...(job.atLimit ? [text('result.agent_step_limit')] : [])].join('\n');
    return { ...base, state: 'done', answer };
  };
  const shownOf = (job: Job): StartedAgent => {
    const { answer: _answer, ...row } = rowOf(job);
    const going = row.state === 'working' && { stepAt: job.stepAt, on: job.on };
    return { ...row, title: job.title, ...(job.as.sub.id !== DEFAULT_AGENT_ID && { agentId: job.as.sub.id }), since: job.since, ...(job.calls > 0 && { calls: job.calls }), ...(job.tokens > 0 && { tokens: job.tokens }), ...going, ...(job.lastTool && { lastTool: job.lastTool }), ...(job.error && { error: job.error }), ...(job.own.id !== undefined && { tabId: job.own.id }), ...(job.callId && { callId: job.callId }) };
  };
  const list = () => [...jobs.values()].map(shownOf);
  const active = () => starting > 0 || [...jobs.values()].some((j) => j.state === 'working');

  // A notice, a while after it settled, unless an agent.wait was told meanwhile or it went on.
  const notify = (job: Job, times: number) => {
    const s = job.settle;
    if (jobs.get(job.row) !== job || job.under || !s.settled || s.times !== times || times <= Math.max(s.seen, s.told)) return; // under: its call is told
    s.told = times;
    const r = rowOf(job);
    const { text: told, shown } = noticeFor(r, job.title, true);
    send({ type: 'agent-notice', row: job.row, state: r.state, text: told, shown, ...(r.conversation && { conversation: r.conversation }) });
  };
  const publish = () => {
    for (const job of jobs.values()) {
      const r = rowOf(job);
      const now = isSettled(r);
      if (now && !job.settle.settled) {
        const times = ++job.settle.times;
        setTimeout(() => notify(job, times), r.state === 'waiting' ? WAITING_GRACE_MS : GRACE_MS);
      }
      job.settle.settled = now;
    }
    send({ type: 'agents', agents: list() });
    if (active() && !beat) beat = setInterval(() => send({ type: 'agents', agents: list() }), HEARTBEAT_MS);
    if (!active() && beat) {
      clearInterval(beat);
      beat = undefined;
    }
    changed();
  };

  const save = async (job: Job, ended = false) => {
    if (!job.keep) return;
    const { sub, label, target } = job.as;
    const history = job.messages;
    const now = Date.now();
    const done = await bestEffort(
      saveConversation(
        {
          id: job.conversation, history, createdAt: job.createdAt, updatedAt: now, model: target.model, providerId: target.cfg.id,
          ...(sub.id !== DEFAULT_AGENT_ID && { agentId: sub.id }), agent: label, ...(owner && { startedBy: owner }),
          ...(job.scope.project && { projectId: job.scope.project.id }), // the chat's project, as the Agents Panel's
          talkedTo: { ...(sub.id !== DEFAULT_AGENT_ID && { id: sub.id }), name: label },
        },
        ended ? job.scope.settings.history : {},
      ),
      'started-agent',
    );
    if (done && !job.saved && jobs.get(job.row) === job) {
      job.saved = true;
      publish();
    }
  };

  const closeTab = async (job: Job) => {
    const tab = job.own.id;
    if (tab === undefined) return;
    Object.assign(job.own, { id: undefined, kept: false });
    job.lastUrl = (await tabUrl(tab)) ?? job.lastUrl;
    await bestEffort(closeBackgroundTab(tab), 'started-agent');
    tabHolds.closedForRun(tab);
  };
  // The user closed its tab meanwhile (kept open, or left where it failed): it opens one anew if it goes on.
  const forgetClosedTab = async (job: Job) => {
    if (job.own.id !== undefined && !(await seenTab(job.own.id))) await closeTab(job);
  };
  // One that goes on after its tab was closed: at the page it was at. Else, one asked (agent.ask) works on the
  // chat's page, as any sub-agent (background/sub-agent openOwnTab): the site the user gave the chat is the one
  // it was asked about. One started starts with no page: blank, until it opens the page its task names.
  const backOf = (job: Job) => (job.lastUrl && /^https?:\/\//i.test(job.lastUrl) ? job.lastUrl : undefined);
  const startsBlank = async (job: Job) => !backOf(job) && !(job.asked && (await ownTabStart(job.scope)));
  const openTab = async (job: Job): Promise<number> => {
    const back = backOf(job);
    if (job.asked && !back) return openOwnTab(job.scope);
    const { settings, msg } = job.scope;
    const tab = await createBackgroundTab(back ?? 'about:blank', { web: settings.webSearch, agentTab: msg.tabId });
    tabHolds.openedForRun(tab);
    if (back) await waitForLoad(tab, LOAD_TIMEOUT_MS);
    return tab;
  };

  // Its turns, one per message given: until none is left, or it is stopped.
  const drive = async (job: Job) => {
    if (job.driving) return;
    job.driving = true;
    const stopped = () => job.controller.signal.aborted;
    try {
      while (job.pending.length && !stopped()) {
        const next = job.pending.shift()!;
        job.messages.push(givenMessage(job.as, { role: 'user', parts: [{ type: 'text', text: next.text, shown: next.shown }, ...(next.parts ?? [])] }));
        Object.assign(job, { state: 'working', since: Date.now(), stepAt: Date.now(), on: 'model', step: 0, atLimit: false, lastTool: undefined, error: undefined });
        publish();
        send({ type: 'agent-session', row: job.row, conversation: job.conversation, history: [...job.messages], working: true });
        void save(job);
        try {
          if (job.stale) {
            // As it is now: its agent may have been given other tools or another model since.
            const { run: from, agent, target: callerTarget } = job.from;
            job.scope = scopeOf(from, job.row, job.controller, job.asks);
            const as = await subAgentOf(job.scope, from.agents.find((a) => a.id === agent.id) ?? agent, 2, callerTarget);
            if ('error' in as) throw new Error(as.error);
            Object.assign(job, { as, stale: false });
          }
          // Its own tab: the one it has, else opened by its first call that needs one.
          await forgetClosedTab(job);
          const own = needsOwnTab(job.as) ? job.own : undefined;
          const ended = await runSubTurn(job.scope, job.as, job.messages, own, job.under?.phases ?? phaseRecorder(() => {}), (evt) => {
            job.under?.event(evt);
            if (evt.type === 'usage') {
              job.tokens += callTokens(evt.usage).input;
              send({ type: 'agent-event', row: job.row, event: evt }); // its session's own meter
              return send({ type: 'agent-usage', usage: evt.usage });
            }
            if (evt.type === 'step-limit') job.atLimit = true;
            if (evt.type !== 'done' && evt.type !== 'step-limit') send({ type: 'agent-event', row: job.row, event: evt }); // its session, as the chat shows it
            if (evt.type !== 'message') return;
            job.messages.push(evt.message);
            job.stepAt = Date.now();
            if (evt.message.role === 'assistant') job.calls += evt.message.parts.filter((p) => p.type === 'tool_call').length;
            job.on = evt.message.role === 'assistant' && evt.message.parts.some((p) => p.type === 'tool_call') ? 'tool' : 'model';
            if (evt.message.role === 'assistant') {
              job.step = job.atLimit ? 1 : job.step + 1; // let go on past its limit: counted anew
              job.atLimit = false;
              const tool = evt.message.parts.findLast((p) => p.type === 'tool_call');
              if (tool?.type === 'tool_call') job.lastTool = tool.name;
            }
            publish();
            void save(job);
          });
          job.atLimit = ended.stepped !== false;
          job.error = ended.failed;
          job.state = ended.failed ? 'failed' : 'done';
        } catch (e) {
          job.error = errorText(e);
          job.state = 'failed';
        }
        if (stopped()) {
          job.state = 'stopped';
          job.messages = markStopped(job.messages, []); // its calls left without a result get one: it may go on
        }
        job.since = Date.now();
        send({ type: 'agent-end', row: job.row, ...(job.state === 'stopped' && { stopped: true }) });
        if (jobs.get(job.row) !== job) return void closeTab(job); // taken away meanwhile: a tab opened since goes too
        // Done with all it was given: its tab closes (opened again where it was, should it go on), unless it
        // asked to keep it (browser.navigate's keep_tab): then it closes once it leaves the list. Failed,
        // stopped, it stays, for the user to see where it was, until it leaves the list.
        if (job.state === 'done' && !job.pending.length && !job.own.kept) await closeTab(job);
        await save(job, true);
        publish();
      }
    } finally {
      job.driving = false;
      for (const told of job.idle.splice(0)) told();
    }
  };

  // One more of them, with its first message to read: not yet running.
  const create = async (run: RunScope, target: SubAgentRun['callerTarget'], agent: AgentProfile, message: PanelMessage): Promise<Job | { failed: string }> => {
    const row = crypto.randomUUID().slice(0, 8);
    const controller = new AbortController();
    const asks = { waiting: 0 };
    const scope = scopeOf(run, row, controller, asks);
    const as = await subAgentOf(scope, agent, 2, target);
    if ('error' in as) return { failed: as.error };
    const keep = historyOn(run.settings) && run.msg.conversationId !== undefined && !run.msg.temporary;
    const conversation = crypto.randomUUID();
    const now = Date.now();
    const job: Job = {
      row, as, scope, own: ownTabOf(() => openTab(job), () => startsBlank(job)), from: { run, agent, target }, stale: false, controller, asks, title: message.title ?? message.shown, conversation, keep, saved: false,
      release: keep ? holdConversation('chat', conversation) : () => {},
      createdAt: now, messages: [], pending: [message], driving: false, state: 'working', step: 0, atLimit: false, since: now, stepAt: now, on: 'model', calls: 0, tokens: 0,
      settle: { settled: false, times: 0, seen: 0, told: 0 }, idle: [],
    };
    jobs.set(row, job);
    return job;
  };

  // What a run of the chat's agent is given to start them, see how they are and talk to them (agent.start,
  // agent.wait, agent.send): `run`, the run that calls; `target`, its provider and model.
  const host = (run: RunScope, target: SubAgentRun['callerTarget']): StartedHost => {
    // Another conversation in this chat: those of the one before stop.
    if (owner !== run.msg.conversationId) stopAll();
    owner = run.msg.conversationId;
    // Those it has: from their next turn, with the settings, agents and tools of this run.
    for (const job of jobs.values()) Object.assign(job, { from: { ...job.from, run, target }, stale: true });
    return {
      start: async ({ agent, message, max, callId }) => {
        const count = [...jobs.values()].filter((j) => !j.asked).length + starting;
        if (count >= max) return { tooMany: count };
        starting++;
        try {
          const job = await create(run, target, agent, message);
          if ('failed' in job) return job;
          if (callId) job.callId = callId;
          void drive(job);
          return { row: job.row };
        } finally {
          starting--;
        }
      },
      // agent.ask: started as any of them, and waited for until it has no turn left (its answer, or it
      // failed or was stopped). The turn stopped stops it; it stays listed, as they do.
      ask: async ({ agent, message, callId }) => {
        const job = await create(run, target, agent, message);
        if ('failed' in job) return { type: 'text', text: job.failed, isError: true };
        const { sub, label, target: its } = job.as;
        const parent = callId === undefined ? undefined : callPhaseId(callId);
        job.asked = true;
        job.under = { event: (evt) => callId && run.send({ type: 'sub', callId, agent: label, event: evt }), phases: run.phases.under(parent) };
        const stop = () => job.controller.abort();
        run.signal.addEventListener('abort', stop, { once: true });
        await new Promise<void>((idle) => {
          job.idle.push(idle);
          void drive(job);
        });
        run.signal.removeEventListener('abort', stop);
        job.under = undefined;
        // Its call has what it got: its tab closes, as any sub-agent's (background/sub-agent), unless it asked
        // to keep it (then once it leaves the list). Written to
        // again in its session, it opens one anew, at the page it was at.
        if (!job.own.kept) await closeTab(job);
        publish();
        job.settle.seen = job.settle.times; // its call is told: no notice follows
        const messages = job.messages.slice(1);
        const trace = { agent: label, messages: [...job.messages] };
        if (parent) run.phases.note(parent, `${label} · ${its.model} · ${messages.filter((m) => m.role === 'assistant').length} model calls · ${messages.flatMap((m) => m.parts).filter((p) => p.type === 'tool_call').length} tool calls${job.state === 'failed' ? ' · failed' : ''}`);
        if (job.state === 'failed') return { type: 'text', text: `The agent "${sub.name}" failed: ${job.error ?? 'no answer'}`, isError: true, trace };
        if (job.state === 'stopped') return { type: 'text', text: `The agent "${sub.name}" was stopped by the user before it finished. Ask them before asking it again for the same task.`, isError: true, trace };
        const cut = messages.findLast((m) => m.cut)?.cut;
        const answer = [
          lastAnswer(messages) || text('result.agent_no_answer'),
          ...(job.atLimit ? [text('result.agent_step_limit')] : []),
          ...(cut ? [text('result.agent_cut', { fragment: fragmentShown(cut) })] : []),
        ].join('\n');
        return { type: 'text', text: `${text('result.agent_answer', { agent: sub.name, answer: markValue(answer, 'tool') })}\n${toolsNote(messages)}`, trace };
      },
      rows: async (only) => {
        // Those it started; one it asked answered its call already.
        const told = [...jobs.values()].filter((j) => (only ? only.includes(j.row) : !j.asked));
        // Told as they are: what each settled so far is seen, no notice follows for it.
        for (const job of told) if (isSettled(rowOf(job))) job.settle.seen = job.settle.times;
        return told.map(rowOf);
      },
      send: async (row, message) => {
        const job = jobs.get(row);
        if (!job) return { noRow: [...jobs.keys()] };
        if (job.state === 'stopped') return { stopped: job.title, byUser: true };
        job.pending.push(message);
        const now = !job.driving;
        void drive(job);
        return { when: now ? 'now' : 'later' };
      },
    };
  };

  // The run one of them works in: the chat's run that started it, with a signal, questions and a tab of
  // its own; nothing of it is sent as the turn's.
  const scopeOf = (run: RunScope, row: string, controller: AbortController, asks: { waiting: number }): RunScope => {
    const { signal } = controller;
    // While one of its questions waits, it is waiting for the user.
    const ask: Questions['ask'] = (question, fallback, until) => {
      asks.waiting++;
      publish();
      return questions.ask((id) => ({ ...question(id), row }) as BackgroundToPanel, fallback, until ?? signal).finally(() => {
        asks.waiting--;
        publish();
      });
    };
    const own: Questions = { ...questions, ask };
    const scope: RunScope = {
      ...run,
      signal,
      send: () => {},
      questions: own,
      interact: askUser(own, send),
      askAccess: (access: AccessRequest) => own.ask((id) => ({ type: 'access', id, ...access }), false, signal),
      phases: phaseRecorder(() => {}),
      started: undefined, // one level only: they start none
      runSubAgent: (sub) => runSubAgent(scope, sub),
    };
    return scope;
  };

  const leave = (job: Job) => {
    jobs.delete(job.row);
    job.controller.abort();
    job.release();
    void closeTab(job);
  };
  // The user's: one that works stops its turn (it stays listed, as stopped, with its tab: written to, it
  // goes on); one that does not leaves the list, its tab closed and its place free again. No row: all of them leave.
  const stop = (row?: string) => {
    if (row === undefined) return stopAll();
    const job = jobs.get(row);
    if (!job) return;
    if (job.state === 'working') job.controller.abort(); // its turn's end marks it stopped (drive)
    else leave(job);
    publish();
  };
  // The user's, written in its session: a message as it is, read now or once its turn ends. One whose turn
  // the user stopped goes on with it (the agent that started it cannot make it go on: agent.send).
  const say = (row: string, said: string, parts: Part[] = []): boolean => {
    const job = jobs.get(row);
    const message = said.trim();
    if (!job || (!message && !parts.length)) return false;
    if (job.controller.signal.aborted) {
      job.controller = new AbortController();
      job.scope = scopeOf(job.from.run, job.row, job.controller, job.asks);
      job.stale = true;
    }
    job.pending.push({ text: message, shown: message, ...(parts.length > 0 && { parts }) });
    void drive(job);
    publish();
    return true;
  };
  function stopAll() {
    if (!jobs.size && !asked.size) return;
    for (const job of [...jobs.values()]) leave(job);
    questions.denyAll();
    publish();
  }

  // For a chat that takes the session over: how they are, and their questions still waiting.
  const resend = () => {
    if (!jobs.size) return;
    send({ type: 'agents', agents: list() });
    for (const job of jobs.values()) send({ type: 'agent-session', row: job.row, conversation: job.conversation, history: [...job.messages], working: job.state === 'working' });
    for (const q of asked.values()) send(q);
  };

  return { host, stop, say, stopAll, active, resend, answer: questions.answer, list };
}
