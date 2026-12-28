// A chat's session: what it runs, the questions it waits on. Bound to the port of the chat that
// opened it. The chat floating on a page loses its port when the page reloads or the agent moves
// it on: its run then goes on a while, away (`detached`), for the chat to take it over when it
// opens there again (`attach`): it is sent the run's history and what came since. Where it cannot
// float again (a page whose frames run nothing: an image its server sandboxed), the side panel takes
// it over instead, once the widget there asked for it (`awayToPanel`). Any other chat
// gone stops its run, as does closing the floating chat or its tab (stopFloating). While it runs or
// is away, the service worker keeps itself awake (its own timers are not slowed down like those of
// a hidden page), and the tabs it uses are not discarded (tab-holds).
// The agents its agent started in the background (started-agents) are the session's, not a run's: they go
// on between its turns, and stop with it.
import { browser } from 'wxt/browser';
import { errorText } from '../core/errors';
import { PORT_NAME, type BackgroundToPanel, type ChatView, type PanelToBackground, type RunTagged } from '../core/protocol';
import { createQuestions } from '../core/questions';
import { isExtensionPage } from '../core/sender';
import { isObject } from '../core/util';
import type { Message, UserReply, UserRequest } from '../core/types';
import { historyAfter, isQuestion } from '../scheduled/history';
import type { Answer, Decision } from '../policy/engine';
import { runAgent, type AwayExtras } from './agent-run';
import { createStartedAgents } from './started-agents';
import type { RunMessage } from './run-setup';
import type { ScriptHost } from './scripts';
import { tabHolds } from '../watches/tab-holds';
import { keepAwake } from './keep-awake';
import { chatViewOf, sessionAlerts } from './session-alerts';
import { fromFloatingFrame } from './frame-tickets';
import { tracePanel } from './panel-trace';
import { appendToLog } from './session-log';
import type { ToolsFor } from './tool-catalog';
import { NO_TAB, RUNNING_CHATS, RUNS_ELSEWHERE, type RunningChats } from '../widget/protocol';

const DETACHED_MS = 60_000;
// A run with no chat (a scheduled task's) waits this long for the user at most, then stops.
export const AWAY_MAX_MS = 12 * 60 * 60_000;

export type AwayState = 'working' | 'waiting' | 'done' | 'failed' | 'stopped';
// A run that starts with no chat (background/scheduled): its message (`history`: its whole conversation, ending
// with what it is given), and what it tells as it goes. It saves its conversation itself while no chat has it
// (`save`); a chat that opens that conversation takes it over (attach), and saves it then.
export interface AwayRun {
  taskId: string;
  msg: RunMessage & { conversationId: string };
  extras: AwayExtras;
  onState: (state: AwayState, info: { error?: string; history: Message[] }) => void;
  save: (history: Message[]) => Promise<void>;
}

// The panel's replies, checked: anything but a known decision denies, and only `true` grants.
const DECISIONS = new Set<Decision>(['allow', 'always', 'session', 'reads', 'deny']);
// The edited values only as strings, by field.
export const confirmAnswer = (msg: { decision: unknown; comment?: unknown; edits?: unknown }): Answer => {
  const edits = isObject(msg.edits) ? Object.fromEntries(Object.entries(msg.edits).filter((e): e is [string, string] => typeof e[1] === 'string')) : {};
  return {
    decision: DECISIONS.has(msg.decision as Decision) ? (msg.decision as Decision) : 'deny',
    ...(typeof msg.comment === 'string' && { comment: msg.comment }),
    ...(Object.keys(edits).length && { edits }),
  };
};
export const userReply = (reply: unknown): UserReply => {
  const answers = (reply as { answers?: unknown } | undefined)?.answers;
  return Array.isArray(answers) && answers.every((a) => Array.isArray(a) && a.every((x) => typeof x === 'string')) ? { answers } : { dismissed: true };
};

type Session = ReturnType<typeof createSession>;

// What the sessions share: the tools, and the sessions there are.
interface Sessions {
  toolsFor: ToolsFor;
  scripts?: ScriptHost; // hosts the scripts that go on in the background: not a session's, they outlive it
  sessions: Set<Session>; // those running, or away with what they ran
  detached: Map<string, Session>; // away, by conversation id
  publishRunning: () => void; // the conversations running changed (RUNNING_CHATS)
}

// What the user tools ask (tools/user). The signal closes the question in the panel unanswered.
function askUser(questions: ReturnType<typeof createQuestions<BackgroundToPanel>>, send: (m: BackgroundToPanel) => void) {
  return (request: UserRequest, signal?: AbortSignal) => {
    let id = '';
    const reply = questions.ask<UserReply>((qid) => {
      id = qid;
      return { type: 'user-request', id, request };
    }, { dismissed: true });
    signal?.addEventListener('abort', () => {
      if (!questions.isWaiting(id)) return;
      questions.answer(id, 'user-request', { dismissed: true });
      send({ type: 'user-closed', id });
    }, { once: true });
    return reply;
  };
}

// `scheduled`: a session made with no chat, for a scheduled task's runs (`first` none).
function createSession(first: Browser.runtime.Port | null, { toolsFor, scripts, sessions, detached, publishRunning }: Sessions, scheduled?: { taskId: string }) {
  let controller: AbortController | null = null;
  let client: Browser.runtime.Port | null = first;
  let tab = first?.sender?.tab?.id; // the chat floats on that tab; none: the side panel (also once it took a floating chat's run over)
  let conversationId: string | undefined;
  let runs = 0; // the run going on, by its number
  let runId: number | undefined; // the panel's number for it, sent back with each event (RunTagged)
  let running = false;
  let start: Message[] = []; // the history the run started from
  let agentId: string | undefined; // the agent it runs as (none: Browser)
  let log: BackgroundToPanel[] = []; // what it sent since
  let dismissedPlans = new Set<string>(); // the plans taken away while it goes
  let away: ReturnType<typeof setTimeout> | undefined;
  const keptAwake = keepAwake();
  const alerts = sessionAlerts(tab, { answer: (id, allow) => answeredInPopup(id, allow), away: scheduled });
  if (!first) alerts.connected(false);
  // A run with no chat: its conversation as it goes, and its questions waiting.
  let job: { run: AwayRun; history: Message[]; waiting: Set<string>; error?: string } | undefined;
  // To the chat whatever run it is at: what the agents started in the background say.
  const aside = (m: BackgroundToPanel) => {
    alerts.sent(m);
    try {
      client?.postMessage(m);
    } catch {
      // its chat is gone a moment
    }
  };
  // Awake while a run goes, it is away, or one of those agents works.
  const stayAwake = (on: boolean) => keptAwake(on || started.active());
  const started = createStartedAgents({ send: aside, settled: alerts.settled, askUser, changed: () => stayAwake(running || !!away) });
  const tagged = (m: BackgroundToPanel, id = runId): RunTagged => (id === undefined ? m : { ...m, runId: id });
  // `id`: the run it comes from, when it may no longer be the latest.
  const send = (m: BackgroundToPanel, id = runId) => {
    if (running && id === runId) appendToLog(log, m);
    if (job && running && id === runId) awayEvent(job, m);
    alerts.sent(m);
    try {
      client?.postMessage(tagged(m, id));
    } catch {
      // its chat is gone a moment: kept in the log
    }
  };
  // A run with no chat: its conversation kept, and saved once it waits for the user (no chat may have it then).
  const awayEvent = (j: NonNullable<typeof job>, m: BackgroundToPanel) => {
    j.history = historyAfter(j.history, m);
    if (m.type === 'error') j.error = m.error;
    if (!isQuestion(m)) return;
    j.waiting.add(m.id);
    j.run.onState('waiting', { history: j.history });
    if (!client) void j.run.save(j.history).catch((e: unknown) => console.error('[scheduled]', e));
  };
  const settledQuestion = (id: string) => {
    alerts.settled(id);
    if (job?.waiting.delete(id) && !job.waiting.size && running) job.run.onState('working', { history: job.history });
  };
  // Questions waiting for the user in the panel (confirm an action, allow a site).
  const questions = createQuestions<BackgroundToPanel>(send, settledQuestion);
  const { denyAll: denyPending } = questions;
  // A reply answers the question it names: the turn's, or one of an agent started in the background.
  const answer: typeof questions.answer = (id, kind, value) => {
    questions.answer(id, kind, value);
    started.answer(id, kind, value);
  };
  const interact = askUser(questions, send);
  // An action answered from the toolbar popup (background/alerts), as its card's plain Allow or Deny: the card goes.
  const answeredInPopup = (id: string, allow: boolean) => {
    answer(id, 'confirm', { decision: allow ? 'allow' : 'deny' });
    aside({ type: 'user-closed', id });
  };

  const cancelAway = () => {
    clearTimeout(away);
    away = undefined;
    stayAwake(running);
    if (conversationId && detached.get(conversationId) === session) detached.delete(conversationId);
  };
  const stopAll = () => {
    controller?.abort();
    denyPending();
    started.stopAll();
    cancelAway();
    sessions.delete(session);
    publishRunning();
  };
  // Its chat's port closed: a floating chat's run goes on away; any other stops.
  // A scheduled task's run goes on away too, whichever chat had it.
  const release = (port: Browser.runtime.Port) => {
    if (port !== client) return; // one that took it over has it
    client = null;
    alerts.connected(false);
    if ((!running && !started.active()) || (tab === undefined && !scheduled) || !conversationId) return stopAll();
    goAway(conversationId);
  };
  const goAway = (id: string) => {
    detached.set(id, session);
    clearTimeout(away);
    away = setTimeout(stopAll, scheduled ? AWAY_MAX_MS : DETACHED_MS);
    stayAwake(true);
  };
  // A chat takes it over: the run's history, then what it sent since (only the questions still
  // waiting), then on as it goes.
  const bind = (port: Browser.runtime.Port, view: ChatView | undefined) => {
    cancelAway();
    client = port;
    tab = fromFloatingFrame(port.sender) ? port.sender?.tab?.id : undefined; // the side panel: as its own
    alerts.connected(true);
    alerts.view(view);
    const waiting = (m: BackgroundToPanel) => !(m.type === 'confirm' || m.type === 'access' || m.type === 'user-request' || m.type === 'more-steps') || questions.isWaiting(m.id);
    // Away for the agents started in the background alone (no run, nothing of one left): no turn comes back.
    if (running || log.length) {
      port.postMessage(tagged({ type: 'resume', history: start }));
      for (const m of log.filter(waiting)) port.postMessage(tagged(m));
    }
    started.resend();
    if (!running) finished();
  };
  const finished = () => {
    log = [];
    if (!started.active()) sessions.delete(session);
  };
  // `awayRun`: a scheduled task's run, with no chat (runAway).
  const handle = async (msg: PanelToBackground, awayRun?: AwayRun) => {
    if (msg.type === 'keepalive' || msg.type === 'attach') return; // keepalive: receiving it is the point
    if (msg.type === 'view') return alerts.view(chatViewOf(msg));
    if (msg.type === 'stop') {
      controller?.abort();
      publishRunning(); // stopped: another chat may run the conversation while this one unwinds
      return denyPending();
    }
    if (msg.type === 'plan-dismissed') {
      dismissedPlans.add(msg.id);
      // A chat that takes the run over is told, with the rest.
      if (running) appendToLog(log, msg);
      return;
    }
    if (msg.type === 'agent-stop') return started.stop(typeof msg.row === 'string' ? msg.row : undefined);
    if (msg.type === 'agent-say') return void (typeof msg.row === 'string' && typeof msg.text === 'string' && started.say(msg.row, msg.text, Array.isArray(msg.parts) ? msg.parts : []));
    if (msg.type === 'confirm-reply') return answer(msg.id, 'confirm', confirmAnswer(msg));
    if (msg.type === 'access-reply') return answer(msg.id, 'access', msg.granted === true);
    if (msg.type === 'user-reply') return answer(msg.id, 'user-request', userReply(msg.reply));
    if (msg.type === 'more-steps-reply') return answer(msg.id, 'more-steps', msg.more === true);
    if (msg.type !== 'run') return; // an unknown message (another version of the panel) never starts a run
    // One conversation, one run at a time: another chat's (the pinned conversation, floating on two
    // tabs) is not raced. This chat's own run goes on as before (replaced by its newer one).
    const asked = typeof msg.runId === 'number' ? msg.runId : undefined;
    const elsewhere = [...sessions].some((s) => s !== session && s.runningOn() === msg.conversationId);
    if (msg.conversationId && elsewhere) {
      awayRun?.onState('failed', { error: 'Its session was running in a chat.', history: msg.history });
      return void client?.postMessage(tagged({ type: 'error', error: RUNS_ELSEWHERE }, asked));
    }
    const mine = ++runs;
    alerts.runStarts();
    runId = asked;
    const ownId = runId;
    // Made at once, so that a Stop (or a newer run) while the tabs are held stops this one.
    controller?.abort();
    const own = (controller = new AbortController());
    running = true;
    start = msg.history;
    agentId = msg.agentId;
    log = [];
    dismissedPlans = new Set();
    conversationId = msg.conversationId;
    job = awayRun && { run: awayRun, history: msg.history, waiting: new Set() };
    const mineJob = job;
    sessions.add(session);
    publishRunning();
    stayAwake(true);
    let releaseTabs: (() => Promise<void>) | undefined;
    try {
      releaseTabs = await tabHolds.holdForRun([tab, msg.tabId]);
      if (!own.signal.aborted && mine === runs) await run(msg, own, ownId, mineJob?.run.extras);
    } catch (e) {
      console.error('[agent]', e);
      send({ type: 'error', error: errorText(e) }, ownId);
    } finally {
      void releaseTabs?.();
      // A scheduled run says how it ended, also when a message sent in its chat took over from it.
      if (mineJob && mine !== runs) mineJob.run.onState(own.signal.aborted ? 'stopped' : mineJob.error ? 'failed' : 'done', { history: mineJob.history, ...(mineJob.error && { error: mineJob.error }) });
      if (mine === runs) {
        running = false;
        if (mineJob) {
          job = undefined;
          const state: AwayState = own.signal.aborted ? 'stopped' : mineJob.error ? 'failed' : 'done';
          mineJob.run.onState(state, { history: mineJob.history, ...(mineJob.error && { error: mineJob.error }) });
          // A chat that has it saves it; else here, and the session goes (nothing will take it over).
          if (!client) {
            await mineJob.run.save(mineJob.history).catch((e: unknown) => console.error('[scheduled]', e));
            cancelAway();
            finished();
          }
        }
        stayAwake(!!away);
        if (client) finished(); // with no chat, kept for it to take the run over
        publishRunning();
      }
    }
  };

  async function run(msg: RunMessage, own: AbortController, id: number | undefined, extras?: AwayExtras) {
    const startedAt = Date.now(); // the response time counts reading the page too
    // Once stopped (or replaced by a new run), nothing more from this run reaches the panel: it
    // has already kept what it showed.
    const sendWhileRunning = (m: BackgroundToPanel) => !own.signal.aborted && send(m, id);
    await runAgent(msg, { toolsFor, signal: own.signal, send: sendWhileRunning, questions, interact, startedAt, dismissedPlans, started, scripts, ...(extras && { away: extras }) });
  }

  // The port went to a run away (attach): this one never had a run, nor will.
  const drop = () => alerts.connected(false);
  // The conversation it runs now (not once stopped: what is left of it only unwinds).
  const runningOn = () => (running && !controller?.signal.aborted ? conversationId : undefined);
  // What the side panel opens to take it over (awayToPanel).
  const handover = () => (conversationId ? { conversationId, history: start, agentId } : undefined);
  // A scheduled task's run, with no chat: away from the start, its conversation saved once it begins.
  const runAway = (r: AwayRun) => {
    conversationId = r.msg.conversationId;
    goAway(r.msg.conversationId);
    void r.save(r.msg.history).catch((e: unknown) => console.error('[scheduled]', e));
    void handle(r.msg, r);
  };
  const session = {
    get tab() {
      return tab;
    },
    scheduled: !!scheduled,
    handle, release, bind, stopAll, drop, runningOn, handover, runAway,
  };
  return session;
}

export function createSessions(toolsFor: ToolsFor, scripts?: ScriptHost) {
  // The conversations running now, for the chats that show one another runs (RUNNING_CHATS): none
  // when the worker starts, its runs gone with the one before.
  // Written only when it changed; the first time (the worker started), always.
  let written: string | undefined;
  const publishRunning = () => {
    const running: RunningChats = {};
    for (const s of shared.sessions) {
      const id = s.runningOn();
      if (id) running[id] = s.tab ?? NO_TAB;
    }
    const now = JSON.stringify(running);
    if (now === written) return;
    written = now;
    const write = now !== '{}' ? browser.storage.session.set({ [RUNNING_CHATS]: running }) : browser.storage.session.remove(RUNNING_CHATS);
    void write.catch((e: unknown) => console.error('[agent]', e));
  };
  const shared: Sessions = { toolsFor, scripts, sessions: new Set(), detached: new Map(), publishRunning };
  publishRunning();
  const stopFloating = (tabId: number) => {
    for (const s of shared.sessions) if (s.tab === tabId) s.stopAll();
  };
  // The run of the chat that floated on a tab, away, for the side panel to take over: asked by the
  // widget there where the chat cannot float again (its page lets no frame run). Only that run, by its
  // conversation, and only once (`handed`).
  const handed = new Set<string>();
  const awayToPanel = (tabId: number) => {
    for (const [id, s] of shared.detached) {
      if (s.tab !== tabId) continue;
      handed.add(id);
      return s.handover();
    }
    return undefined;
  };

  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== PORT_NAME) return;
    if (!isExtensionPage(port.sender)) return port.disconnect(); // the chat's port: never a page's content script
    let session = createSession(port, shared);
    let view: ChatView | undefined; // as the chat last said, for a run away it takes over
    port.onDisconnect.addListener(() => session.release(port));
    port.onMessage.addListener((msg: PanelToBackground) => {
      if (msg.type === 'view') view = chatViewOf(msg);
      if (msg.type === 'run') tracePanel({ event: 'run', ...(view?.windowId !== undefined && { windowId: view.windowId }) }); // background/panel-trace
      if (msg.type === 'attach') {
        // Only the chat floating on the same tab takes a run away over; or the side panel, one handed to it.
        // A scheduled task's run: any chat that opens its conversation.
        const away = shared.detached.get(msg.conversationId);
        if (!away || (!away.scheduled && (fromFloatingFrame(port.sender) ? away.tab !== port.sender?.tab?.id : !handed.delete(msg.conversationId)))) return;
        session.drop();
        session = away;
        away.bind(port, view);
        return;
      }
      void session.handle(msg);
    });
  });

  // A scheduled task's run, with no chat (background/scheduled). False: its conversation runs now (in a chat).
  const runAway = (r: AwayRun): boolean => {
    if ([...shared.sessions].some((s) => s.runningOn() === r.msg.conversationId) || shared.detached.has(r.msg.conversationId)) return false;
    createSession(null, shared, { taskId: r.taskId }).runAway(r);
    return true;
  };

  return { stopFloating, awayToPanel, runAway };
}
