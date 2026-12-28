// The scripts running in the background (background/scripts, script/runs) in the panel: their rows in the
// top bar's watches menu (WatchesMenu), each with its steps, drawn as a plan's, and its log; what one asks,
// as cards in the chat that started it; and that chat going on by itself with its news and its end.
import { useEffect, useState, useSyncExternalStore, type ReactNode, type UIEvent } from 'react';
import { limit } from '../../core/limits';
import { SCRIPT_ANSWER, SCRIPT_STOP, type ScriptReply } from '../../core/protocol';
import { sendRuntime } from '../../core/runtime';
import type { SentText } from '../../core/types';
import { plural } from '../../core/util';
import { lineShown, scriptMessage, wakeMessage, wakeSaid } from '../../script/run-text';
import { dismissScriptRun, isGoing, loadScriptRuns, putBackScript, SCRIPT_RUNS_KEY, scriptWakeDue, stepAt, stepsDone, takeScriptEnd, takeScriptNews, takeScriptWakes, unreadLines, unreadWakes, type ScriptQuestion, type ScriptRunning } from '../../script/runs';
import { watchKey } from '../../storage/watch';
import { useStableCallback } from '../../ui/useStableCallback';
import { lineTime } from '../../watches/log-text';
import type { Confirmation } from './agent-state';
import { ConfirmationCards, type Asked } from './ConfirmCards';
import { changed, given, subscribe } from './given';
import { PlanSteps } from './UserCards';

export function useScriptRuns(): ScriptRunning[] {
  const [runs, setRuns] = useState<ScriptRunning[]>([]);
  useEffect(() => {
    const reload = () => void loadScriptRuns().then(setRuns);
    reload();
    return watchKey('session', SCRIPT_RUNS_KEY, reload);
  }, []);
  return runs;
}

// Steps that come close together are told together: once quiet for a moment, or not later than the most.
const QUIET_MS = 3000;
const MOST_MS = 15_000;

// When the chat of a running script goes on with what it logged; none: nothing to tell, or not before it ends.
export function scriptNewsDue(r: ScriptRunning): number | undefined {
  if (!isGoing(r)) return undefined;
  // What it called wake() with comes by itself (scriptWakeDue).
  const lines = unreadLines(r).lines.filter((l) => !l.wake);
  if (r.wake === 'interval') return lines.length ? (r.wokeAt ?? r.startedAt) + (r.wakeMinutes ?? 1) * 60_000 : undefined;
  if (r.wake !== 'step') return undefined;
  // A step ended: it came to the next. Its first one tells nothing new.
  const steps = lines.filter((l) => (l.step ?? 0) > 1);
  return steps.length ? Math.min(steps.at(-1)!.at + QUIET_MS, steps[0]!.at + MOST_MS) : undefined;
}

// What the scripts this conversation runs tell it, to go on by itself, one at a time, while the chat can send
// (`ready`): that one ended, else what is new or what one called wake() with, once it is due, as many times in a
// row as Settings → Limits lets notices wake it. As useWatchContinuation: refused, it is put back, to go once the chat is ready again.
export function useScriptContinuation(conversationId: string, ready: boolean, send: (message: SentText) => boolean | undefined | Promise<boolean | undefined>) {
  const runs = useScriptRuns().filter((r) => r.conversationId === conversationId);
  useSyncExternalStore(subscribe, () => given.version);
  const [now, setNow] = useState(Date.now);
  const over = runs.find((r) => !isGoing(r) && !r.over && r.wake !== 'never');
  const next = runs
    .flatMap((r) => {
      const news = scriptNewsDue(r);
      const call = scriptWakeDue(r);
      return [...(news === undefined ? [] : [{ r, due: news, call: false }]), ...(call === undefined ? [] : [{ r, due: call, call: true }])];
    })
    .sort((a, b) => a.due - b.due)[0];
  const due = !over && given.notices < limit('panelNotices') ? next?.due : undefined;
  const news = due !== undefined && due <= now ? next!.r : undefined;
  const called = news && next!.call;
  useEffect(() => {
    if (due === undefined) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, due - Date.now()));
    return () => clearTimeout(timer);
  }, [due]);
  const tells = over ? `end:${over.id}` : called ? `wake:${news.id}:${news.wakesTold ?? 0}` : news && `news:${news.id}:${news.told ?? 0}`;
  const goOn = useStableCallback(async () => {
    if (!over && called) {
      const was = await takeScriptWakes(news.id);
      if (!was || !unreadWakes(was).length) return; // another chat with this conversation open got them
      if (!(await send(wakeMessage(was)))) return void (await putBackScript(was));
      given.notices++;
      return changed();
    }
    const was = over ? await takeScriptEnd(over.id) : news && (await takeScriptNews(news.id, true));
    if (!was || (!over && !unreadLines(was).lines.length)) return; // another chat with this conversation open got it
    if (!(await send(scriptMessage(was)))) return void (await putBackScript(was));
    if (over) return;
    given.notices++;
    changed();
  });
  useEffect(() => {
    if (tells && ready) void goOn();
  }, [tells, ready, goOn]);
}

// The top bar button's mark: how far the script running is, "!" when one waits for you or did not end well,
// ✓ when all ended.
export function scriptsMark(runs: ScriptRunning[]): { shown: string; said: string } | undefined {
  if (!runs.length) return undefined;
  if (runs.some((r) => r.asks?.length)) return { shown: '!', said: 'one waits for you' };
  const going = runs.find((r) => isGoing(r) && r.steps) ?? runs.find(isGoing);
  if (going) return going.steps ? { shown: `${stepsDone(going)}/${going.steps.length}`, said: `${stepsDone(going)} of ${plural(going.steps.length, 'step')} done` } : undefined;
  return runs.some((r) => r.state === 'failed' || r.state === 'cut') ? { shown: '!', said: 'one did not end well' } : { shown: '✓', said: 'ended' };
}

// "45 s", "12 min", "2 h 5 min".
export const lasted = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
};
const took = (r: ScriptRunning) => lasted((r.endedAt ?? Date.now()) - r.startedAt);
// Why it stopped, or was cut short.
const STOPPED_BY: Partial<Record<NonNullable<ScriptRunning['why']>, string>> = { you: 'by you', model: 'by the model (background.stop)' };
const CUT_BY: Partial<Record<NonNullable<ScriptRunning['why']>, string>> = {
  worker: "the extension's background stopped",
  update: 'the extension was updated',
  unknown: 'unknown stop (the extension was reloaded, or the browser closed)',
};
const cutWhy = (r: ScriptRunning) => CUT_BY[r.why ?? 'worker'] ?? CUT_BY.worker!;
function hintOf(r: ScriptRunning, here: boolean): string {
  if (r.asks?.length) return here ? 'Its card is in the chat' : 'Its card is in its conversation';
  const at = lineTime(r.endedAt ?? r.startedAt);
  switch (r.state) {
    case 'running':
      return `Started ${at} · ${wakeSaid(r)}`;
    case 'done':
      return `Ended ${at}, after ${took(r)}`;
    case 'failed':
      return `Failed ${at}: ${r.error ?? ''}`;
    case 'cut':
      return `Cut short ${at}, after ${took(r)}: ${cutWhy(r)}`;
    case 'stopped':
      return `Stopped${r.why && STOPPED_BY[r.why] ? ` ${STOPPED_BY[r.why]}` : ''} ${at}, after ${took(r)}`;
  }
}

// The call again, as you would ask for it: written in the message box; the card asks you before it runs.
const againText = (r: ScriptRunning) => {
  const given = Object.fromEntries(Object.entries((r.args ?? {}) as Record<string, unknown>).filter(([, v]) => v !== null));
  return `Run $${r.tool} again${Object.keys(given).length ? `, with ${JSON.stringify(given)}` : ''}.`;
};

// Its log, the lines the model has not got yet marked; empty, it says what goes there.
export function ScriptLog({ run: r, onScroll }: { run: ScriptRunning; onScroll?: (e: UIEvent<HTMLOListElement>) => void }) {
  const fresh = unreadLines(r).lines.length;
  if (!r.log.length) return <div className="hint">{isGoing(r) ? 'Nothing in its log yet' : 'Nothing in its log'}: only what its script says with note() and step() goes there.</div>;
  return (
    <ol className="watch-log" aria-label={`Log of ${r.tool}`} onScroll={onScroll}>
      {r.log.map((l, i) => (
        <li key={`${l.at}-${i}`} className={i >= r.log.length - fresh ? 'new' : undefined}><time>{lineTime(l.at)}</time><span>{lineShown(l)}</span></li>
      ))}
    </ol>
  );
}
// What it is doing, though it logs nothing: its requests and tool calls, and the latest one.
export const CallsLine = ({ run: { calls } }: { run: ScriptRunning }) =>
  calls ? <span className="hint script-hint" title={calls.last}>{plural(calls.count, 'call')} · latest {lineTime(calls.at)}: {calls.last}</span> : null;

// `open`: with its steps and log in view; else its bar alone. `here`: the chat shown is its own; else `goOn`
// opens it.
export function ScriptRow({ run: r, open, here, goOn, onWrite }: { run: ScriptRunning; open: boolean; here: boolean; goOn: ReactNode; onWrite: (text: string) => void }) {
  const [picked, setPicked] = useState<boolean>();
  const going = isGoing(r);
  const asking = !!r.asks?.length;
  const shown = picked ?? (open && r.state !== 'done');
  const at = stepAt(r);
  const bad = r.state === 'failed' || r.state === 'cut' || r.state === 'stopped';
  const done = r.steps && `${stepsDone(r)}/${r.steps.length}`;
  return (
    <div className={`watch-row script-row${going ? '' : ' ended'}`}>
      <span className={`session-dot ${asking ? 'waiting' : r.state === 'cut' ? 'failed' : r.state}`} aria-hidden="true" />
      <div className="watch-text"><strong title={r.tool}>{r.tool}</strong></div>
      <span className="hint">{asking ? 'waiting for you' : `${done ?? ''}${r.state === 'done' ? ' ✓' : ''}`}</span>
      <button className="link-button" aria-expanded={shown} onClick={() => setPicked(!shown)}>{shown ? 'Hide' : 'Show'}</button>
      {!here && (asking || (!going && !r.over)) && goOn}
      {bad && here && <button className="menu-option" title="Writes it in the message box; it starts over, and asks you first" onClick={() => onWrite(againText(r))}>Run again</button>}
      {going
        ? <button className="menu-option" onClick={() => void sendRuntime({ type: SCRIPT_STOP, id: r.id })}>Stop</button>
        : <button className="menu-option" onClick={() => void dismissScriptRun(r.id)}>Dismiss</button>}
      {!shown && r.steps && <div className="script-steps"><div className={`plan-progress${asking ? ' asking' : bad ? ' failed' : ''}`} aria-hidden="true"><i style={{ width: `${(stepsDone(r) / r.steps.length) * 100}%` }} /></div></div>}
      {!shown && at !== undefined && <span className="hint">Step {at} · {r.steps![at - 1]!.title}</span>}
      {shown && (
        <div className="script-steps">
          {r.steps && <PlanSteps steps={r.steps} at={asking ? 'asking' : bad ? 'failed' : undefined} />}
          <ScriptLog run={r} />
          {r.result !== undefined && <div className="watch-log script-result">{r.result}</div>}
          <ScriptDetails run={r} />
        </div>
      )}
      {(going || shown) && <CallsLine run={r} />}
      <span className="hint script-hint">{hintOf(r, here)}</span>
    </div>
  );
}

// What it is, to check what it does: when it started and for how long it has run (counted as it goes), its
// time limit, when it wakes the chat, its arguments, the tools it may call, the site it reaches, its code.
export function ScriptDetails({ run: r }: { run: ScriptRunning }) {
  const going = isGoing(r);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!going) return;
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [going]);
  const args = r.args && typeof r.args === 'object' && Object.keys(r.args).length ? JSON.stringify(r.args, null, 2) : undefined;
  const ran = (r.endedAt ?? now) - r.startedAt;
  return (
    <details className="script-details">
      <summary>Details</summary>
      <dl>
        <dt>Task</dt><dd><code>{r.id}</code></dd>
        <dt>Started</dt><dd>{new Date(r.startedAt).toLocaleString()}</dd>
        <dt>{going ? 'Running for' : 'Ran for'}</dt><dd>{lasted(ran)}{going && r.timeMs ? ` of ${lasted(r.timeMs)} at most` : ''}</dd>
        {!going && r.endedAt && <><dt>Ended</dt><dd>{new Date(r.endedAt).toLocaleString()}</dd></>}
        <dt>Wake</dt><dd>{wakeSaid(r)}</dd>
        <dt>Log</dt><dd>{plural(r.lines, 'line')}{r.lines > r.log.length ? `, the latest ${r.log.length} kept` : ''}</dd>
        {r.uses && <><dt>Tools it calls</dt><dd>{r.uses.join(', ')}</dd></>}
        {r.site && <><dt>Site it reaches</dt><dd>{r.site}</dd></>}
        {args && <><dt>Arguments</dt><dd><pre className="script-code">{args}</pre></dd></>}
        <dt>Code</dt><dd>{r.code ? <pre className="script-code" aria-label={`Code of ${r.tool}`}>{r.code}</pre> : <span className="hint">Not kept: started by an earlier version.</span>}</dd>
      </dl>
    </details>
  );
}

const cardOf = (r: ScriptRunning, q: ScriptQuestion): Confirmation => {
  const at = stepAt(r);
  const by = `${r.tool}${at === undefined ? '' : ` · step ${at}`}`;
  switch (q.type) {
    case 'confirm': {
      const { type: _type, ...asked } = q;
      return { kind: 'action', ...asked, agent: by };
    }
    case 'access': {
      const { type: _type, ...asked } = q;
      return { kind: 'access', ...asked, reason: `${by} asks: ${asked.reason ?? `to read the tab “${asked.title}”.`}` };
    }
    case 'user-request':
      return { kind: 'user', id: q.id, request: q.request };
    case 'more-steps':
      return { kind: 'more-steps', id: q.id, agent: q.agent, steps: q.steps };
  }
};
const reply = (r: ScriptReply) => void sendRuntime({ type: SCRIPT_ANSWER, reply: r });
const ANSWERS: Omit<Asked, 'confirmations'> = {
  respond: (id, decision, comment, edits) => reply({ type: 'confirm-reply', id, decision, comment, ...(edits && { edits }) }),
  respondAccess: (id, granted) => reply({ type: 'access-reply', id, granted }),
  respondUser: (id, answer) => reply({ type: 'user-reply', id, reply: answer }),
  respondMore: (id, more) => reply({ type: 'more-steps-reply', id, more }),
};

// What the scripts of this conversation ask you, each saying whose it is: they wait, whatever the turn does.
export function ScriptAsks({ conversationId }: { conversationId: string }) {
  const runs = useScriptRuns().filter((r) => r.conversationId === conversationId && r.asks?.length);
  if (!runs.length) return null;
  return <ConfirmationCards agent={{ ...ANSWERS, confirmations: runs.flatMap((r) => r.asks!.map((q) => cardOf(r, q))) }} />;
}
