// Hosts the scripts that run in the background (a custom tool with `background`, ToolContext startJob): each
// goes on after the turn that started it, whatever its chat does, also with the panel closed, with its own
// signal, its calls asked as the model's would be. How far each is goes to storage (script/runs), where the
// panel reads it; what one asks waits there too, its time stopped, until a chat with its conversation answers
// it. The worker is kept awake while any runs; one that starts again marks those the last left as cut short.
// Its end, and each time it wakes its chat, leave its conversation unread (history/read-marks).
import { bestEffort, errorText } from '../core/errors';
import { limit } from '../core/limits';
import { SCRIPT_ANSWER, SCRIPT_STOP } from '../core/protocol';
import { createQuestions } from '../core/questions';
import { onRuntime } from '../core/runtime';
import { isExtensionPage } from '../core/sender';
import type { BackgroundJob, BackgroundJobRun, UserReply, UserRequest } from '../core/types';
import { noteHappening } from '../history/read-marks';
import { scriptHappening } from '../history/unread';
import { addScriptRun, cutScriptRuns, INBOX_MOST, LOG_LINES, saveScriptRun, WAKES_KEPT, type ScriptOwn, type ScriptQuestion, type ScriptState, type ScriptWhy } from '../script/runs';
import { toWireName } from '../core/tool-registry';
import { noticeOf } from '../tools/user/notices';
import { NOTIFY_TOOL } from '../tools/user/shapes';
import { tabHolds } from '../watches/tab-holds';
import { chatShownIn, clearAlert, raiseAlert } from './alerts';
import { keepAwake } from './keep-awake';
import { questionAlert } from './question-kinds';
import type { RunScope } from './run-setup';
import { confirmAnswer, userReply } from './session';

const SAVE_MS = 250; // how far one is goes to storage this often at most
const CALL_CHARS = 120; // of its latest call, shown in the menu

// What one asks the user with, for the run its tools work in (background/agent-run).
export type JobIo = Pick<RunScope, 'signal' | 'questions' | 'interact'>;
export interface JobHost {
  conversationId: string;
  tabId?: number; // the tab its tools work on: held from being discarded
  callTool: (io: JobIo, onTab: (tabId: number) => void) => BackgroundJobRun['callTool']; // onTab: told the tab each call works on
}

export type ScriptHost = ReturnType<typeof createScriptHost>;

// What happened to one, told to its conversation.
const tell = async (r: Pick<ScriptOwn, 'conversationId' | 'tool' | 'state' | 'error'>, woke?: string) => {
  const h = scriptHappening(r, Date.now(), woke);
  if (h) await bestEffort(noteHappening(r.conversationId, h), 'read-marks');
};

export function createScriptHost() {
  // stoppedBy: who stopped it, once stopped.
  const jobs = new Map<string, { controller: AbortController; questions: JobIo['questions']; give: (text: string) => number; stoppedBy?: ScriptWhy }>();
  const awake = keepAwake();
  // Before any starts: those a worker that is gone left are not taken for these.
  const ready = bestEffort(cutScriptRuns().then(async (cut) => {
    for (const r of cut) await tell(r);
  }), 'script-runs');

  const start = async (job: BackgroundJob, at: JobHost): Promise<string> => {
    await ready;
    const own: ScriptOwn = {
      id: crypto.randomUUID().slice(0, 8), tool: job.tool, args: job.args, conversationId: at.conversationId, wake: job.wake,
      ...(job.callId !== undefined && { callId: job.callId }),
      ...(job.wakeMinutes !== undefined && { wakeMinutes: job.wakeMinutes }),
      ...(job.code !== undefined && { code: job.code }), ...(job.uses && { uses: job.uses }), ...(job.site && { site: job.site }), ...(job.timeMs !== undefined && { timeMs: job.timeMs }),
      startedAt: Date.now(), state: 'running', log: [], lines: 0,
    };
    await addScriptRun({ ...own }, limit('backgroundScripts'), (n) => new Error(`Too many scripts run in the background already (${n}): the most allowed is set in Settings → Limits.`));
    void run(job, at, own);
    return own.id;
  };

  const run = async (job: BackgroundJob, at: JobHost, own: ScriptOwn) => {
    const controller = new AbortController();
    const { signal } = controller;
    let saving: ReturnType<typeof setTimeout> | undefined;
    let ended = false; // nothing more is saved but its end
    const save = () => {
      if (ended) return;
      saving ??= setTimeout(() => {
        saving = undefined;
        void bestEffort(saveScriptRun({ ...own }), 'script-runs');
      }, SAVE_MS);
    };
    const line = (text: string, step?: number, mark?: 'wake' | 'received') => {
      own.log = [...own.log, { at: Date.now(), text, ...(step !== undefined && { step }), ...(mark && { [mark]: true as const }) }].slice(-LOG_LINES);
      own.lines++;
      save();
    };

    // Its questions: kept with it until answered. While one waits, its time does not run.
    let waitedMs = 0;
    let waitingFrom = 0;
    const settled = (id: string) => {
      clearAlert(id);
      if (!own.asks?.some((q) => q.id === id)) return;
      own.asks = own.asks.filter((q) => q.id !== id);
      if (!own.asks.length) {
        own.asks = undefined;
        waitedMs += Date.now() - waitingFrom;
      }
      save();
    };
    const questions: JobIo['questions'] = createQuestions((q) => {
      const asked = q as ScriptQuestion; // it asks nothing else
      if (!own.asks) waitingFrom = Date.now();
      own.asks = [...(own.asks ?? []), asked];
      save();
      const alert = questionAlert(asked);
      // An action may be answered from the toolbar popup, as its card's plain Allow or Deny.
      const answer = asked.type === 'confirm' && !asked.problem && !asked.edited ? (allow: boolean) => questions.answer(asked.id, 'confirm', { decision: allow ? 'allow' : 'deny' }) : undefined;
      if (alert) void raiseAlert(asked.id, alert.kind, { message: alert.message, where: { sidePanel: true }, inView: chatShownIn(undefined), ...(answer && { answer }) });
    }, settled);
    const interact = (request: UserRequest, until?: AbortSignal) => {
      let id = '';
      const reply = questions.ask<UserReply>((qid) => {
        id = qid;
        return { type: 'user-request', id: qid, request };
      }, { dismissed: true }, signal);
      until?.addEventListener('abort', () => questions.answer(id, 'user-request', { dismissed: true }), { once: true });
      return reply;
    };

    // What the model sends it (background.send), in order, until its receive() takes each.
    const inbox: string[] = [];
    let waiting: ((text: string | null) => void) | undefined;
    const take = (text: string | null) => {
      if (text !== null) line(text, undefined, 'received');
      return text;
    };
    const give = (text: string): number => {
      if (inbox.length >= INBOX_MOST) throw new Error(`The task ${own.id} has ${INBOX_MOST} messages waiting already: its script reads them with receive().`);
      inbox.push(text);
      const count = inbox.length;
      if (waiting) {
        const answer = waiting;
        waiting = undefined;
        answer(take(inbox.shift()!));
      }
      return count;
    };
    const receive = (ms?: number) => {
      if (inbox.length) return Promise.resolve(take(inbox.shift()!));
      return new Promise<string | null>((resolve) => {
        const timer = ms === undefined ? undefined : setTimeout(() => {
          waiting = undefined;
          resolve(null);
        }, ms);
        signal.addEventListener('abort', () => resolve(null), { once: true });
        waiting = (text) => {
          clearTimeout(timer);
          resolve(text);
        };
      });
    };

    const entry: { controller: AbortController; questions: JobIo['questions']; give: (text: string) => number; stoppedBy?: ScriptWhy } = { controller, questions, give };
    jobs.set(own.id, entry);
    awake(true);
    const release = await tabHolds.holdForRun([at.tabId]).catch(() => undefined);
    const callTool = at.callTool({ signal, questions, interact }, (tabId) => {
      if (own.tabId === tabId) return;
      own.tabId = tabId;
      save();
    });
    let state: ScriptState = 'done';
    try {
      const result = await job.run({
        signal,
        callTool: async (name, args) => {
          const r = await callTool(name, args);
          // What it notified the user of (user.notify) stays in its log: no call of it shows in the chat.
          if (toWireName(name) === NOTIFY_TOOL && !r.isError) line(`Notified: ${noticeOf(args).title}`);
          return r;
        },
        plan: (titles) => {
          own.steps = titles.map((title) => ({ title, status: 'pending' }));
          save();
        },
        step: (n, detail) => {
          const steps = own.steps ?? [];
          const before = steps.findIndex((s) => s.status === 'in_progress') + 1;
          // One it leaves keeps its detail; the one it is at has the one just said.
          own.steps = steps.map((s, i) => (i + 1 < n ? { ...s, status: 'done' } : i + 1 > n ? { title: s.title, status: 'pending' } : { title: s.title, status: 'in_progress', ...(detail && { detail }) }));
          if (before === n) save();
          else line(steps[n - 1]!.title, n);
        },
        note: (text) => line(text),
        // A line in its log; and, but under 'never', its chat goes on with it (the panel, ScriptsMenu).
        wake: (text) => {
          if (job.wake !== 'never') {
            own.wakes = [...(own.wakes ?? []), { at: Date.now(), text }].slice(-WAKES_KEPT);
            own.wakeCount = (own.wakeCount ?? 0) + 1;
            void tell(own, text);
          }
          line(text, undefined, 'wake');
        },
        receive,
        call: (what) => {
          const count = (own.calls?.count ?? 0) + 1;
          own.calls = { count, last: what.slice(0, CALL_CHARS), at: Date.now() };
          save();
          return (outcome) => {
            if (own.calls?.count !== count) return; // a later one is shown
            own.calls = { ...own.calls, last: `${what.slice(0, CALL_CHARS)} → ${outcome}` };
            save();
          };
        },
        waited: () => waitedMs + (own.asks ? Date.now() - waitingFrom : 0),
      });
      if (result !== undefined) own.result = result;
      own.steps = own.steps?.map((s) => (s.status === 'in_progress' ? { ...s, status: 'done' } : s));
    } catch (e) {
      state = signal.aborted ? 'stopped' : 'failed';
      if (!signal.aborted) own.error = errorText(e);
      else if (entry.stoppedBy) own.why = entry.stoppedBy;
    }
    ended = true;
    clearTimeout(saving);
    jobs.delete(own.id);
    controller.abort(); // what it left under way: a call it did not wait for
    questions.denyAll();
    own.asks = undefined;
    // Stopped, nobody waits for its end: its chat does not go on with it.
    await bestEffort(saveScriptRun({ ...own, state, endedAt: Date.now() }, state === 'stopped' || job.wake === 'never' ? true : undefined), 'script-runs');
    await tell({ ...own, state });
    awake(jobs.size > 0);
    void release?.();
  };

  // `by`: you, from the panel's menu; the model, with background.stop.
  const stop = (id: string, by: Extract<ScriptWhy, 'you' | 'model'> = 'model'): boolean => {
    const job = jobs.get(id);
    if (job) {
      job.stoppedBy ??= by;
      job.controller.abort();
    }
    return !!job;
  };
  // A message for one that runs (background.send): how many wait for its receive(), this one included; none: it
  // does not run.
  const send = (id: string, text: string): number | undefined => jobs.get(id)?.give(text);

  return { start, stop, send, ready, jobs };
}

export function listenScripts(host: ScriptHost) {
  // From the panel only: a page's content script neither stops one nor answers for the user.
  onRuntime(SCRIPT_STOP, ({ id }, sender) => {
    if (isExtensionPage(sender)) host.stop(id, 'you');
  });
  onRuntime(SCRIPT_ANSWER, ({ reply }, sender) => {
    if (!isExtensionPage(sender)) return;
    for (const { questions } of host.jobs.values()) {
      if (reply.type === 'confirm-reply') questions.answer(reply.id, 'confirm', confirmAnswer(reply));
      if (reply.type === 'access-reply') questions.answer(reply.id, 'access', reply.granted === true);
      if (reply.type === 'user-reply') questions.answer(reply.id, 'user-request', userReply(reply.reply));
      if (reply.type === 'more-steps-reply') questions.answer(reply.id, 'more-steps', reply.more === true);
    }
  });
}
