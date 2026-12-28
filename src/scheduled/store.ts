// The scheduled tasks, what each keeps between runs, and their logs.
// A task gives an agent reach (it may act without asking, on a timer), so it is kept as the page widget's
// actions are (storage/secret-part): read whole from storage/secrets, which content scripts cannot reach; the
// copy in storage.local is never read for what it does, and a task a page wrote there is off. What each keeps
// between runs (`scheduledState`) and its log (`scheduledRuns`) are in storage.local: they give no reach.
import { browser } from 'wxt/browser';
import { createCollection } from '../storage/collection';
import { withSecretPart } from '../storage/secret-part';
import { storageRecord } from '../storage/area';
import { serialized } from '../storage/serial';
import { watchKey } from '../storage/watch';
import type { ScheduledTask, TaskRun, TaskState } from './types';

export const TASKS_KEY = 'scheduledTasks';
export const STATE_KEY = 'scheduledState';
export const RUNS_KEY = 'scheduledRuns';
export const RUNS_KEPT_PER_TASK = 50;

type Part = Omit<ScheduledTask, 'id' | 'icon'>;
const partOf = ({ id: _id, icon: _icon, ...rest }: ScheduledTask): Part => rest;
export const taskStore = withSecretPart<ScheduledTask, Part>(createCollection<ScheduledTask>(TASKS_KEY, []), {
  secret: 'scheduledTasks',
  pick: partOf,
  // Without its part kept (written to storage.local by a page): off.
  put: (t, part) => (part ? { id: t.id, ...(t.icon !== undefined && { icon: t.icon }), ...part } : { ...t, enabled: false }),
});

const stateWrites = serialized(STATE_KEY);
const runWrites = serialized(RUNS_KEY);

export const loadStates = () => storageRecord<TaskState>('local', STATE_KEY);
export const loadState = async (id: string): Promise<TaskState> => (await loadStates())[id] ?? {};

// Changes a task's state as stored now (the same object back: nothing to write); returns it changed.
export const changeState = (id: string, change: (s: TaskState) => TaskState): Promise<TaskState> =>
  stateWrites(async () => {
    const all = await loadStates();
    const was = all[id] ?? {};
    const next = change(was);
    if (next !== was) await browser.storage.local.set({ [STATE_KEY]: { ...all, [id]: next } }); // unchanged: not written
    return next;
  });

export const loadRuns = () => storageRecord<TaskRun[]>('local', RUNS_KEY);

// A line added to its log, or one changed (by its id): the latest RUNS_KEPT_PER_TASK, newest first.
export const putRun = (taskId: string, run: TaskRun): Promise<void> =>
  runWrites(async () => {
    const all = await loadRuns();
    const was = all[taskId] ?? [];
    const runs = was.some((r) => r.id === run.id) ? was.map((r) => (r.id === run.id ? run : r)) : [run, ...was].slice(0, RUNS_KEPT_PER_TASK);
    await browser.storage.local.set({ [RUNS_KEY]: { ...all, [taskId]: runs } });
  });
export const changeRun = (taskId: string, runId: string, change: (r: TaskRun) => TaskRun): Promise<void> =>
  runWrites(async () => {
    const all = await loadRuns();
    const runs = (all[taskId] ?? []).map((r) => (r.id === runId ? change(r) : r));
    await browser.storage.local.set({ [RUNS_KEY]: { ...all, [taskId]: runs } });
  });

// Runs left going by a worker that is gone (the browser closed, the extension restarted or updated): stopped. Their
// run lived in that worker's memory, so a new one finds them as they were left. Returns how many.
export const stopLeftRuns = (why: string): Promise<number> =>
  runWrites(async () => {
    const all = await loadRuns();
    let n = 0;
    const left = (r: TaskRun) => r.outcome === 'checking' || r.outcome === 'working' || r.outcome === 'waiting';
    const next = Object.fromEntries(Object.entries(all).map(([id, runs]) => [id, runs.map((r) => (left(r) ? (n++, { ...r, outcome: 'stopped' as const, error: why }) : r))]));
    if (n) await browser.storage.local.set({ [RUNS_KEY]: next });
    return n;
  });

// A task gone: its state and log too.
export async function forgetTask(id: string): Promise<void> {
  await stateWrites(async () => {
    const { [id]: _gone, ...rest } = await loadStates();
    await browser.storage.local.set({ [STATE_KEY]: rest });
  });
  await runWrites(async () => {
    const { [id]: _gone, ...rest } = await loadRuns();
    await browser.storage.local.set({ [RUNS_KEY]: rest });
  });
}

export const onRunsChanged = (cb: () => void) => {
  const a = watchKey('local', RUNS_KEY, cb);
  const b = watchKey('local', STATE_KEY, cb);
  return () => {
    a();
    b();
  };
};

// The tasks whose latest run waits for the user.
export const waitingTasks = (tasks: readonly ScheduledTask[], runs: Record<string, TaskRun[]>) => tasks.filter((t) => runs[t.id]?.[0]?.outcome === 'waiting');
