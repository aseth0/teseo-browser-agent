// Scheduled tasks, run by the service worker while the browser is open (scheduled/types). What wakes it:
// - Every… and On days at a time: an alarm per task (`sched:<id>`) at its next run, kept in its state; a run
//   missed while the browser was closed happens once as the worker starts (its time has passed);
// - When the browser starts: runtime.onStartup sets a one-shot alarm (`sched-start:<id>`) a minute later;
// - When a page opens: tabs.onUpdated (complete) on the task's sites, at most once every N minutes per site.
// A run checks first (background/scheduled-check, no model) and goes on only when the answer changed or stopped
// matching; then it tells the user (a notification) or wakes its agent in the task's session, with no chat:
// background/session runAway, which a chat that opens that session takes over. Its session is unread once the
// run ends (history/read-marks).
import { browser } from 'wxt/browser';
import { lastAnswer } from '../agents/ask';
import { DEFAULT_AGENT_ID } from '../agents/builtins';
import { agentById, agentLabel, agentStore } from '../agents/profiles';
import { bestEffort, errorText } from '../core/errors';
import { onRuntime } from '../core/runtime';
import { isExtensionPage } from '../core/sender';
import { ellipsis, originOf } from '../core/util';
import type { Message } from '../core/types';
import { loadConversation, renameConversation, saveConversation } from '../history/store';
import { noteHappening } from '../history/read-marks';
import { turnHappening } from '../history/unread';
import { callPage } from '../page/bridge';
import { matchesAny } from '../skills/match';
import { activeTarget, historyOn, thinkingLevel } from '../storage/settings-select';
import { judge } from '../scheduled/judge';
import { modelFrom, runMessage } from '../scheduled/message';
import { SCHEDULED_PICK, SCHEDULED_RUN, SCHEDULED_TRY } from '../scheduled/protocol';
import { inWindow, nextRunAt, startsToday } from '../scheduled/schedule';
import { stopLeftRuns, changeRun, changeState, loadState, putRun, taskStore } from '../scheduled/store';
import { START_DELAY_MS, type ScheduledTask, type TaskRun, type Trigger } from '../scheduled/types';
import { runCheck } from './scheduled-check';
import { showScheduledTask } from './scheduled-show';
import type { AwayRun, AwayState } from './session';
import { settingsNow } from './settings';

const ALARM = 'sched:';
const START_ALARM = 'sched-start:';
const NOTIFY = 'sched-note:';
const LATE_MS = 2 * 60_000; // an alarm this late was missed (the browser was closed)
const ANSWER_CHARS = 200;

interface Sessions {
  runAway: (r: AwayRun) => boolean;
}

const timed = (t: ScheduledTask) => t.when.kind === 'once' || t.when.kind === 'cron' || t.when.kind === 'every' || t.when.kind === 'weekly';
const whenKey = (t: ScheduledTask) => JSON.stringify(t.when);

export function listenScheduled(sessions: Sessions) {
  const running = new Set<string>(); // the tasks whose run goes on: one at a time each
  // A worker that starts has no run going: those its last one left going stopped with it.
  void stopLeftRuns('Stopped: the browser closed, or the extension restarted, while it ran. Its session keeps what it did.').catch((e: unknown) => console.error('[scheduled]', e));

  // The alarms as the tasks say: each timed task's at its next run (worked out anew when its When changed),
  // none for one off or gone. A next run already past (missed while the browser was closed) is due now.
  const sync = async () => {
    const [tasks, alarms] = await Promise.all([taskStore.load(), browser.alarms.getAll()]);
    const due = new Map(tasks.filter((t) => t.enabled && timed(t)).map((t) => [t.id, t]));
    for (const a of alarms) if (a.name.startsWith(ALARM) && !due.has(a.name.slice(ALARM.length))) await browser.alarms.clear(a.name);
    const now = Date.now();
    // One off (or no longer timed) forgets its next run: turned on again, it counts from then, not as missed.
    for (const t of tasks) if (!due.has(t.id)) await changeState(t.id, (s) => (s.nextAt === undefined ? s : { ...s, nextAt: undefined, whenKey: undefined }));
    for (const t of due.values()) {
      const s = await changeState(t.id, (s) => (s.whenKey === whenKey(t) && s.nextAt ? s : { ...s, whenKey: whenKey(t), nextAt: nextRunAt(t.when, now) }));
      if (s.nextAt) await browser.alarms.create(ALARM + t.id, { when: Math.max(s.nextAt, now + 1000) });
    }
  };
  const syncNow = () => void sync().catch((e: unknown) => console.error('[scheduled]', e));
  syncNow();
  taskStore.onChanged(syncNow);

  browser.runtime.onStartup.addListener(() => {
    void taskStore.load().then((tasks) => {
      for (const t of tasks) if (t.enabled && startsToday(t.when, Date.now())) void browser.alarms.create(START_ALARM + t.id, { when: Date.now() + START_DELAY_MS });
    });
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name.startsWith(START_ALARM)) return void runById(alarm.name.slice(START_ALARM.length), 'start');
    if (!alarm.name.startsWith(ALARM)) return;
    const id = alarm.name.slice(ALARM.length);
    void (async () => {
      const task = (await taskStore.load()).find((t) => t.id === id);
      if (!task?.enabled || !timed(task)) return;
      const now = Date.now();
      const was = await loadState(id);
      // Early (an alarm the browser kept from before a change): set again for when it is due.
      if (was.nextAt && was.nextAt > now + 5000) return void (await browser.alarms.create(alarm.name, { when: was.nextAt }));
      const next = nextRunAt(task.when, now);
      await changeState(id, (s) => ({ ...s, nextAt: next }));
      if (next) await browser.alarms.create(alarm.name, { when: next });
      const late = was.nextAt !== undefined && now - was.nextAt > LATE_MS;
      // Once: its run is this one; it turns itself off, and stays in the list with its run.
      if (task.when.kind === 'once') await taskStore.update(id, { enabled: false });
      // Missed outside its window of the day: not run, only set again.
      if (task.when.kind === 'every' && !inWindow(task.when.window, now)) return;
      await runTask(task, late ? 'missed' : 'timer');
    })().catch((e: unknown) => console.error('[scheduled]', e));
  });

  // A page that opened on a task's sites, at most once every N minutes per site.
  browser.tabs.onUpdated.addListener((tabId, info, tab) => {
    if (info.status !== 'complete' || !/^https?:\/\//i.test(tab.url ?? '')) return;
    const url = tab.url!;
    void taskStore.load().then(async (tasks) => {
      for (const t of tasks) {
        if (!t.enabled || t.when.kind !== 'page' || !matchesAny(t.when.where, url)) continue;
        const site = originOf(url);
        const every = t.when.perSiteMinutes * 60_000;
        let go = false;
        await changeState(t.id, (s) => {
          const last = s.sites?.[site];
          if (last !== undefined && Date.now() - last < every) return s;
          go = true;
          return { ...s, sites: { ...s.sites, [site]: Date.now() } };
        });
        if (go) await runTask(t, 'page', { tabId, url });
      }
    }).catch((e: unknown) => console.error('[scheduled]', e));
  });

  // From the Agents Panel only.
  onRuntime(SCHEDULED_RUN, ({ taskId }, sender) => {
    if (!isExtensionPage(sender)) return;
    return taskStore.load().then(async (tasks) => {
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return { error: 'This task is not there any more.' };
      if (running.has(task.id)) return { error: 'It is running now.' };
      void runTask(task, 'now');
      return { ok: true as const };
    });
  });
  onRuntime(SCHEDULED_TRY, ({ check }, sender) => {
    if (!isExtensionPage(sender)) return;
    return runCheck(check).then((r) => r, (e: unknown) => ({ error: errorText(e) }));
  });
  onRuntime(SCHEDULED_PICK, ({ url }, sender) => {
    if (!isExtensionPage(sender)) return;
    return pickOn(url).catch((e: unknown) => ({ error: errorText(e) }));
  });

  browser.notifications.onClicked.addListener((nid) => {
    if (!nid.startsWith(NOTIFY)) return;
    void browser.notifications.clear(nid).catch(() => undefined);
    void showScheduledTask(nid.slice(NOTIFY.length).split(':')[0]!).catch((e: unknown) => console.error('[scheduled]', e));
  });

  const runById = (id: string, trigger: Trigger) =>
    void taskStore.load().then((tasks) => {
      const t = tasks.find((x) => x.id === id);
      if (t?.enabled && (trigger !== 'start' || startsToday(t.when, Date.now()))) return runTask(t, trigger);
    }).catch((e: unknown) => console.error('[scheduled]', e));

  // A run: its check, then what happens, each told in its line of the log.
  async function runTask(task: ScheduledTask, trigger: Trigger, opened?: { tabId: number; url: string }): Promise<void> {
    if (running.has(task.id)) return;
    running.add(task.id);
    const run: TaskRun = { id: crypto.randomUUID(), at: Date.now(), trigger, outcome: 'checking', ...(opened && { site: originOf(opened.url).replace(/^https?:\/\//, '') }) };
    const set = (patch: Partial<TaskRun>) => changeRun(task.id, run.id, (r) => ({ ...r, ...patch }));
    try {
      await putRun(task.id, run);
      let values: { before?: string | null; after?: string | null; source?: string } = {};
      if (task.check.kind !== 'none') {
        const read = await runCheck(task.check, opened);
        const before = (await loadState(task.id)).last ?? null;
        let fire = false;
        await changeState(task.id, (s) => {
          const j = judge(task.check, s, read.value);
          fire = j.fire;
          return j.next;
        });
        values = { before, after: read.value, source: read.source };
        await set({ before, after: read.value, checkMs: read.ms });
        if (!fire) return await set({ outcome: 'no-change' });
      }
      const { then } = task;
      if (then.kind === 'tell') {
        await set({ outcome: 'told' });
        return tell(task, run.id, values);
      }
      if (then.kind === 'tool') return await set({ outcome: 'failed', error: 'Run a tool is not available yet.' });
      await wake(task, then, run, values);
    } catch (e) {
      await set({ outcome: 'failed', error: errorText(e) }).catch(() => undefined);
    } finally {
      running.delete(task.id);
    }
  }

  function tell(task: ScheduledTask, runId: string, values: { before?: string | null; after?: string | null }) {
    const changed = task.check.kind !== 'none' ? `${values.before ?? '(none)'} → ${values.after ?? '(not found)'}` : 'It ran.';
    void browser.notifications
      .create(`${NOTIFY}${task.id}:${runId}`, { type: 'basic', iconUrl: browser.runtime.getURL('/icon/128.png'), title: task.name, message: ellipsis(changed, 200, { total: true }), silent: true })
      .catch((e: unknown) => console.error('[scheduled]', e));
  }

  // Its agent woken in the task's session (always the same one), with no chat.
  async function wake(task: ScheduledTask, then: Extract<ScheduledTask['then'], { kind: 'agent' }>, run: TaskRun, values: { before?: string | null; after?: string | null; source?: string }) {
    const settings = await settingsNow();
    const agents = await agentStore.load();
    const agent = agentById(agents, then.agentId);
    if (then.agentId && then.agentId !== DEFAULT_AGENT_ID && !agent) throw new Error('Its agent is not there any more, or is switched off.');
    const { provider, model } = activeTarget(settings, agent);
    if (!provider || !model) throw new Error('No model is set up: Settings → Providers.');
    const state = await loadState(task.id);
    const kept = state.conversationId ? await loadConversation(state.conversationId) : undefined;
    const conversationId = kept ? kept.id : (state.conversationId ?? crypto.randomUUID());
    const before: Message[] = kept?.history ?? [];
    const starts = (state.runStarts ?? []).filter((i) => i < before.length);
    const { from, earlier } = modelFrom(before.length, starts);
    const message: Message = { ...runMessage(task, then.message, values, earlier), ...(agent && { agent: agent.id }) };
    const history = [...before, message];
    await changeState(task.id, (s) => ({ ...s, conversationId, runStarts: [...starts, before.length] }));
    const label = agent ? agentLabel(agent) : 'Browser';
    const saving = historyOn(settings);
    let named = !!kept;
    const save = async (h: Message[]) => {
      if (!saving) return;
      await saveConversation(
        { id: conversationId, history: h, createdAt: run.at, updatedAt: Date.now(), model, providerId: provider.id, ...(agent && { agentId: agent.id }), agent: label, origin: 'manager', ...(then.projectId && { projectId: then.projectId }), talkedTo: { ...(agent && { id: agent.id }), name: label } },
        settings.history,
      );
      if (!named) {
        named = true;
        await renameConversation(conversationId, task.name);
      }
    };
    const startedAt = Date.now();
    const onState = (s: AwayState, info: { error?: string; history: Message[] }) => {
      const answer = lastAnswer(info.history.slice(history.length));
      void changeRun(task.id, run.id, (r) => ({
        ...r, outcome: s, conversationId: saving ? conversationId : undefined,
        ...(s !== 'working' && s !== 'waiting' && { agentMs: Date.now() - startedAt }),
        ...(answer && { answer: ellipsis(answer, ANSWER_CHARS, { total: true }) }),
        ...(info.error && { error: info.error }),
      })).catch((e: unknown) => console.error('[scheduled]', e));
      const ended = saving && (s === 'done' || s === 'failed') ? turnHappening(info.history, info.error ?? '', Date.now()) : undefined;
      if (ended) void bestEffort(noteHappening(conversationId, ended), 'read-marks');
    };
    const thinking = thinkingLevel(settings, provider.id, model);
    const started = sessions.runAway({
      taskId: task.id,
      msg: {
        type: 'run', history, providerId: provider.id, model, includePage: false, conversationId, ownTab: true, sentAt: Date.now(),
        ...(agent && { agentId: agent.id }), ...(then.projectId && { projectId: then.projectId }), ...(thinking && { thinking }),
      },
      extras: { ...(from > 0 && { modelFrom: from }), ...(then.mode !== 'ask' && { policy: then.mode }), ...(then.tools && { onlyTools: then.tools }) },
      onState,
      save,
    });
    if (!started) throw new Error('Its session is working in a chat now.');
    onState('working', { history });
  }
}

// The user picks, on the tab open at that address (brought to the front), the element a check reads.
async function pickOn(url: string) {
  const tabs = await browser.tabs.query({});
  const page = (u: string | undefined) => (u ?? '').split('#')[0]!.split('?')[0]!;
  const tab = tabs.find((t) => page(t.url) === page(url)) ?? tabs.find((t) => originOf(t.url) === originOf(url));
  if (tab?.id === undefined) return { error: `Open ${url} in a tab first, then pick on it.` };
  await browser.tabs.update(tab.id, { active: true });
  if (tab.windowId !== undefined) await browser.windows.update(tab.windowId, { focused: true });
  const picked = await callPage(tab.id, { op: 'pick-text', prompt: 'Click the text the task looks at (Esc gives up)' });
  return picked ?? { cancelled: true as const };
}
