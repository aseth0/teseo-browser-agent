// The scripts running in the background (a custom tool with `background`) and those ended since, until
// dismissed: kept in storage.session, for the panel to list them (its steps, its log, what it asks) and to
// go on with the chat that started each. The background runs them and writes how far they are
// (background/scripts); a worker that starts again marks those it left as cut short. storage.session goes
// when the extension is reloaded or updated and when the browser closes: a copy in the extension's own
// IndexedDB (storage/secrets, "scriptRuns") brings the list back then, those it left running cut short too.
import { browser } from 'wxt/browser';
import type { BackgroundToPanel } from '../core/protocol';
import type { BackgroundJob } from '../core/types';
import { storageList } from '../storage/area';
import { readSecret, updateSecret } from '../storage/secrets';
import { serialized } from '../storage/serial';
import type { PlanStep } from '../tools/user/shapes';

export const SCRIPT_RUNS_KEY = 'scriptRuns';
// The model's tools over them (tools/custom/background-tasks).
export const SCRIPT_RUN_TOOLS = ['background.start', 'background.list', 'background.read', 'background.send', 'background.stop'];
export const INBOX_MOST = 20; // messages waiting for one's receive(), at most
export const LOG_LINES = 200; // the latest lines a script keeps
const ENDED_KEPT = 10; // ended scripts kept for their log once their chat went on
export const WAKES_KEPT = 20; // the latest texts of wake() kept until told
export const WAKE_GAP_MS = 60_000; // between two times wake() wakes the chat of one script, at least

// 'end': its chat goes on once, when it ends; 'step': also as each step ends; 'interval': also every
// wakeMinutes, if its log grew; 'call': only when the script calls wake(), and when it ends; 'never'.
// Under every one but 'never', wake() wakes the chat too.
export const SCRIPT_WAKES = ['end', 'step', 'interval', 'call', 'never'] as const satisfies readonly BackgroundJob['wake'][];

// A line of its log: a note, the step it came to (its number), or what it called wake() with.
export interface ScriptLine {
  at: number;
  text: string;
  step?: number;
  wake?: true;
  received?: true; // what receive() gave it
}
// A call of wake(), until its chat goes on with it.
export interface ScriptWake {
  at: number;
  text: string;
}

// What it asks the user: as a chat's run would ask it on its port.
export type ScriptQuestion = Extract<BackgroundToPanel, { type: 'confirm' | 'access' | 'user-request' | 'more-steps' }>;

// 'cut': the extension, or the browser, restarted while it ran.
export type ScriptState = 'running' | 'done' | 'failed' | 'stopped' | 'cut';
// Why it was stopped: by you (Stop, in the menu) or by the model (background.stop). Why it was cut short:
// the extension's worker started again (the list still there), the extension was updated (the list
// back from its copy, by another version), or unknown (back from its copy: the extension was reloaded,
// or the browser closed or crashed).
export type ScriptWhy = 'you' | 'model' | 'worker' | 'update' | 'unknown';

export interface ScriptRunning {
  id: string;
  tool: string;
  args: unknown;
  callId?: string; // the call that started it: the chat shows its log under it
  conversationId: string;
  wake: BackgroundJob['wake'];
  wakeMinutes?: number;
  code?: string; // what it runs, the tools it may call, the site it reaches and its time limit (BackgroundJob)
  uses?: string[];
  site?: string;
  timeMs?: number;
  startedAt: number;
  state: ScriptState;
  why?: ScriptWhy; // stopped or cut short: why, when known
  endedAt?: number;
  steps?: PlanStep[]; // none: it said no plan()
  asks?: ScriptQuestion[]; // waiting for the user
  log: ScriptLine[];
  lines: number; // how many there have been
  tabId?: number; // the tab its calls last worked on (background/job-tab); none: on none yet, or a run of a build before it
  calls?: { count: number; last: string; at: number }; // its requests and tool calls: how many, the latest and how it went
  wakes?: ScriptWake[]; // the latest calls of wake() that wake the chat (none under 'never')
  wakeCount?: number; // how many there have been
  error?: string;
  result?: string; // what it returned, as text
  // The panel's: how many lines the model got, when its chat last went on with some, and that it went on
  // with its end (or that nobody waits for it: stopped). And how many calls of wake() it got, and when the
  // latest went.
  told?: number;
  wokeAt?: number;
  over?: true;
  wakesTold?: number;
  calledAt?: number;
}
type PanelOwn = 'told' | 'wokeAt' | 'over' | 'wakesTold' | 'calledAt';
export type ScriptOwn = Omit<ScriptRunning, PanelOwn>;

export const isGoing = (r: ScriptRunning) => r.state === 'running';

// As the menu lists them: those running first, the latest started first in each.
export const latestFirst = (runs: ScriptRunning[]) => [...runs].sort((a, b) => Number(isGoing(b)) - Number(isGoing(a)) || b.startedAt - a.startedAt);

// The step it is at, or was at when it ended: from 1; none before its first, or with no plan.
export const stepAt = (r: Pick<ScriptRunning, 'steps'>): number | undefined => {
  const at = r.steps?.findIndex((s) => s.status === 'in_progress') ?? -1;
  return at < 0 ? undefined : at + 1;
};
export const stepsDone = (r: Pick<ScriptRunning, 'steps'>) => r.steps?.filter((s) => s.status === 'done').length ?? 0;

// The calls of wake() its chat has not gone on with yet, the latest kept; and when it goes on with them:
// not sooner than a minute after the last time (WAKE_GAP_MS). None: none waits, or it no longer runs.
export function unreadWakes(r: ScriptRunning): ScriptWake[] {
  const count = (r.wakeCount ?? 0) - (r.wakesTold ?? 0);
  return count > 0 ? (r.wakes ?? []).slice(-count) : [];
}
export function scriptWakeDue(r: ScriptRunning): number | undefined {
  const waiting = isGoing(r) ? unreadWakes(r) : [];
  return waiting.length ? Math.max(waiting[0]!.at, (r.calledAt ?? 0) + WAKE_GAP_MS) : undefined;
}

// The lines the model has not got yet, and how many more there were, no longer kept.
export function unreadLines(r: ScriptRunning): { lines: ScriptLine[]; dropped: number } {
  const count = r.lines - (r.told ?? 0);
  return { lines: r.log.slice(Math.max(0, r.log.length - count)), dropped: Math.max(0, count - r.log.length) };
}

export const loadScriptRuns = () => storageList<ScriptRunning>('session', SCRIPT_RUNS_KEY);
// The copy, with the version of the extension that wrote it. Written after storage.session, at best: a
// copy that could not be written leaves the list as it is.
const COPY = 'scriptRuns';
interface RunsCopy {
  version: string;
  runs: ScriptRunning[];
}
const version = () => browser.runtime.getManifest().version;
async function keepCopy(runs: ScriptRunning[]): Promise<void> {
  try {
    await updateSecret<RunsCopy>(COPY, () => ({ value: runs.length ? { version: version(), runs } : undefined, notify: false }));
  } catch (e) {
    console.error('[script-runs] copy', e);
  }
}
const write = async (next: ScriptRunning[]) => {
  await browser.storage.session.set({ [SCRIPT_RUNS_KEY]: next });
  await keepCopy(next);
};
const changing = serialized('script-runs');
const change = (edit: (list: ScriptRunning[]) => ScriptRunning[]) =>
  changing(async () => {
    const list = await loadScriptRuns();
    const next = edit(list);
    if (next !== list) await write(next);
  });
const changeRun = (id: string, edit: (r: ScriptRunning) => ScriptRunning) => change((list) => list.map((r) => (r.id === id ? edit(r) : r)));

// Added while fewer than `most` run, judged in the same change; else `tooMany` is thrown.
export const addScriptRun = (r: ScriptRunning, most: number, tooMany: (running: number) => Error) =>
  change((list) => {
    const running = list.filter(isGoing).length;
    if (running >= most) throw tooMany(running);
    return [...list, r];
  });
// How far it is, as the background has it: what the panel keeps in it stays.
export const saveScriptRun = (own: ScriptOwn, over?: true) =>
  changeRun(own.id, (r) => ({
    ...(r.told !== undefined && { told: r.told }), ...(r.wokeAt !== undefined && { wokeAt: r.wokeAt }), ...((over || r.over) && { over: true as const }),
    ...(r.wakesTold !== undefined && { wakesTold: r.wakesTold }), ...(r.calledAt !== undefined && { calledAt: r.calledAt }), ...own,
  }));
export const dismissScriptRun = (id: string) => change((list) => list.filter((r) => r.id !== id || isGoing(r)));

// When it was last heard of: its latest line or call, else its start.
const lastSeen = (r: ScriptRunning) => Math.max(r.startedAt, r.log.at(-1)?.at ?? 0, r.calls?.at ?? 0);
// Those a worker that is gone left running: cut short. With storage.session gone (the extension reloaded
// or updated, the browser restarted), the list comes back from its copy, those cut short as of when they
// were last heard of. Those cut short now.
export const cutScriptRuns = (): Promise<ScriptRunning[]> =>
  changing(async () => {
    const here = await loadScriptRuns();
    const copy = here.length ? undefined : await readSecret<RunsCopy>(COPY).catch(() => undefined);
    const list = copy?.runs ?? here;
    if (!list.some(isGoing) && !copy) return [];
    const why: ScriptWhy = !copy ? 'worker' : copy.version !== version() ? 'update' : 'unknown';
    const cut = (r: ScriptRunning) => ({ ...r, state: 'cut' as const, why, endedAt: copy ? lastSeen(r) : Date.now(), asks: undefined });
    await write(list.map((r) => (isGoing(r) ? cut(r) : r)));
    return list.filter(isGoing).map(cut);
  });

// What it logged since the model last got it, now taken as got, once: by a chat that goes on with it, or by
// background.read. It comes as it was, to put back what it had got.
export async function takeScriptNews(id: string, waking?: true): Promise<ScriptRunning | undefined> {
  let taken: ScriptRunning | undefined;
  await changeRun(id, (r) => {
    taken = r;
    return { ...r, told: r.lines, ...(waking && { wokeAt: Date.now() }) };
  });
  return taken;
}
// Its calls of wake() not told yet, now taken as told, once, by the chat that goes on with them. As it was.
export async function takeScriptWakes(id: string): Promise<ScriptRunning | undefined> {
  let taken: ScriptRunning | undefined;
  await changeRun(id, (r) => {
    taken = r;
    return { ...r, wakesTold: r.wakeCount ?? 0, calledAt: Date.now() };
  });
  return taken;
}
// The same for its end: by the one chat that goes on with it, or none.
export async function takeScriptEnd(id: string): Promise<ScriptRunning | undefined> {
  let taken: ScriptRunning | undefined;
  await change((list) => {
    taken = list.find((r) => r.id === id && !isGoing(r) && !r.over);
    if (!taken) return list;
    // Its calls of wake() not told are in its log, which goes with its end.
    const next = list.map((r) => (r === taken ? { ...r, over: true as const, told: r.lines, wakesTold: r.wakeCount ?? 0 } : r));
    const old = next.filter((r) => r.over && !isGoing(r)).slice(0, -ENDED_KEPT);
    return next.filter((r) => !old.includes(r));
  });
  return taken;
}
// Put back as it was: its chat could not go on yet.
export const putBackScript = (was: ScriptRunning) =>
  changeRun(was.id, ({ wokeAt: _wokeAt, over: _over, calledAt: _calledAt, ...r }) => ({
    ...r, told: Math.min(r.told ?? 0, was.told ?? 0), wakesTold: Math.min(r.wakesTold ?? 0, was.wakesTold ?? 0),
    ...(was.wokeAt !== undefined && { wokeAt: was.wokeAt }), ...(was.calledAt !== undefined && { calledAt: was.calledAt }),
  }));
