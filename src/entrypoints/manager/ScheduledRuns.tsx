// A scheduled task's runs on its page: a lane (the last 24 hours, 7 or 30 days, and what is to come) with a tick
// per run, colored by what happened, and the next ones dashed; below it, a table of every run kept, each opening
// below its row with its steps. A tick picks its row.
import { useMemo, useState } from 'react';
import { nextRunAt } from '../../scheduled/schedule';
import type { RunOutcome, ScheduledTask, TaskRun, TaskState } from '../../scheduled/types';

const HOUR = 3_600_000;
const SPANS = { '24 h': 24 * HOUR, '7 d': 7 * 24 * HOUR, '30 d': 30 * 24 * HOUR } as const;
type Span = keyof typeof SPANS;

export const OUTCOME: Record<RunOutcome, { label: string; dot: string }> = {
  checking: { label: 'Checking', dot: 'busy' },
  'no-change': { label: 'No change', dot: '' },
  told: { label: 'Told you', dot: 'ok' },
  working: { label: 'Working', dot: 'busy' },
  waiting: { label: 'Waiting for you', dot: 'warn' },
  done: { label: 'Done', dot: 'ok' },
  stopped: { label: 'Stopped', dot: '' },
  failed: { label: 'Failed', dot: 'error' },
};
const quiet = (r: TaskRun) => r.outcome === 'no-change' || r.outcome === 'checking';
const TRIGGER: Record<TaskRun['trigger'], string> = { now: 'Run now', timer: 'Its time', missed: 'Missed, run at start', start: 'Browser start', page: 'A page opened' };

const time = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
export function whenLabel(at: number, now: number) {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const day = new Date(at).setHours(0, 0, 0, 0);
  if (day === today) return `Today ${time(at)}`;
  if (day === today - 86_400_000) return `Yesterday ${time(at)}`;
  if (day === today + 86_400_000) return `Tomorrow ${time(at)}`;
  return `${new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${time(at)}`;
}
const took = (r: TaskRun) => {
  const ms = (r.checkMs ?? 0) + (r.agentMs ?? 0);
  return ms ? (ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`) : '';
};

// Its timed runs to come, up to `until` (at most 400: every 5 minutes for a day is 288).
function comingRuns(task: ScheduledTask, state: TaskState | undefined, now: number, until: number): number[] {
  if (!task.enabled) return [];
  const out: number[] = [];
  for (let t = state?.nextAt && state.nextAt > now ? state.nextAt : nextRunAt(task.when, now); t !== undefined && t <= until && out.length < 400; t = nextRunAt(task.when, t)) out.push(t);
  return out;
}

export function RunsLane({ task, runs, state, now, picked, onPick }: { task: ScheduledTask; runs: TaskRun[]; state: TaskState | undefined; now: number; picked?: string; onPick: (id: string) => void }) {
  const [span, setSpan] = useState<Span>('24 h');
  const ms = SPANS[span];
  const end = now + ms / 4; // a quarter for what is to come
  const start = end - ms;
  const at = (t: number) => `${((t - start) / ms) * 100}%`;
  const shown = runs.filter((r) => r.at >= start && r.at <= end);
  const coming = useMemo(() => comingRuns(task, state, now, end), [task, state, now, end]);
  const axis = Array.from({ length: 7 }, (_, i) => start + (i * ms) / 6);
  const label = (t: number) => (span === '24 h' ? time(t) : new Date(t).toLocaleDateString(undefined, span === '7 d' ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' }));
  const changes = shown.filter((r) => !quiet(r) && r.outcome !== 'failed').length;
  const failed = shown.filter((r) => r.outcome === 'failed').length;
  return (
    <section className="sched-lane" aria-label="Runs on a lane">
      <div className="sched-lane-head">
        <b>{span === '24 h' ? 'The last day' : `The last ${span === '7 d' ? 'week' : 'month'}`}</b>
        <span className="muted">{[`${shown.length} ${shown.length === 1 ? 'run' : 'runs'}`, `${changes} ${changes === 1 ? 'change' : 'changes'}`, failed && `${failed} failed`, coming[0] && `next ${whenLabel(coming[0], now)}`].filter(Boolean).join(' · ')}</span>
        <span className="sched-seg" role="radiogroup" aria-label="Span">
          {(Object.keys(SPANS) as Span[]).map((s) => <button key={s} type="button" role="radio" aria-checked={s === span} className={s === span ? 'on' : undefined} onClick={() => setSpan(s)}>{s}</button>)}
        </span>
      </div>
      <div className="sched-ticks">
        {coming.map((t) => <span key={`n${t}`} className="sched-tick next" style={{ left: at(t) }} title={`Next: ${whenLabel(t, now)}`} />)}
        {shown.map((r) => (
          <button key={r.id} type="button" className={`sched-tick ${OUTCOME[r.outcome].dot || 'quiet'}${r.id === picked ? ' sel' : ''}`} style={{ left: at(r.at) }} title={`${whenLabel(r.at, now)}: ${OUTCOME[r.outcome].label}`} aria-label={`${whenLabel(r.at, now)}: ${OUTCOME[r.outcome].label}`} onClick={() => onPick(r.id)} />
        ))}
        <span className="sched-now" style={{ left: at(now) }}><span>now</span></span>
      </div>
      <div className="sched-axis" aria-hidden>{axis.map((t) => <span key={t}>{label(t)}</span>)}</div>
      <div className="sched-legend muted"><span><i className="status-dot ok" />woke the agent or told you</span><span><i className="status-dot warn" />waits for you</span><span><i className="status-dot error" />failed</span><span><i className="status-dot" />no change</span><span><i className="sched-next-dot" />next</span></div>
    </section>
  );
}

type Filter = 'all' | 'changes' | 'waiting' | 'failed';
const FILTERS: { id: Filter; label: string; keep: (r: TaskRun) => boolean }[] = [
  { id: 'all', label: 'All', keep: () => true },
  { id: 'changes', label: 'Changes', keep: (r) => !quiet(r) && r.outcome !== 'failed' },
  { id: 'waiting', label: 'Waiting', keep: (r) => r.outcome === 'waiting' },
  { id: 'failed', label: 'Failed', keep: (r) => r.outcome === 'failed' },
];
const PAGE = 25;

function CheckCell({ r }: { r: TaskRun }) {
  if (r.outcome === 'failed') return <span className="error-text">{r.error ?? 'It failed.'}</span>;
  if (r.before !== undefined && r.after !== undefined && r.before !== r.after && !quiet(r)) return <span className="sched-change"><del>{r.before ?? '(none)'}</del> → <ins>{r.after ?? '(not found)'}</ins></span>;
  if (r.after !== undefined) return <span>{r.after ?? '(not found)'}</span>;
  return <span className="muted">{r.site ?? '—'}</span>;
}

export function RunsTable({ task, runs, now, open, onOpen, onRun, onOpenSession }: { task: ScheduledTask; runs: TaskRun[]; now: number; open?: string; onOpen: (id: string | undefined) => void; onRun: () => void; onOpenSession: (id: string) => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [hideQuiet, setHideQuiet] = useState(false);
  const [count, setCount] = useState(PAGE);
  const keep = FILTERS.find((f) => f.id === filter)!.keep;
  const listed = runs.filter((r) => keep(r) && !(hideQuiet && quiet(r)));
  const page = listed.slice(0, Math.max(count, listed.findIndex((r) => r.id === open) + 1));
  const agent = task.then.kind === 'agent';
  const cols = agent ? 7 : 6;
  return (
    <section className="sched-table-wrap" aria-label="Every run">
      <div className="sched-table-head">
        <h2>Runs</h2>
        <span className="muted">{runs.length} kept, newest first</span>
        <span className="sched-filters">
          {FILTERS.map((f) => <button key={f.id} type="button" aria-pressed={f.id === filter} onClick={() => setFilter(f.id)}>{f.label}</button>)}
          <button type="button" aria-pressed={hideQuiet} onClick={() => setHideQuiet(!hideQuiet)}>Hide no change</button>
        </span>
      </div>
      {!runs.length ? (
        <div className="sched-empty"><b>No runs yet</b><span className="muted">{task.enabled ? 'Its runs show here as they happen.' : 'It is off: switch it on, or run it now.'}</span><button className="primary" onClick={onRun}>Run it now</button></div>
      ) : !listed.length ? (
        <p className="muted sched-hint">No run here.</p>
      ) : (
        <table className="sched-table" aria-label="Runs">
          <thead><tr><th>When</th><th>Started by</th><th>Outcome</th><th>{task.check.kind === 'none' ? 'Site' : 'Check'}</th>{agent && <th>Agent</th>}<th>Took</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {page.flatMap((r) => {
              const o = OUTCOME[r.outcome];
              const isOpen = r.id === open;
              const row = (
                <tr key={r.id} id={`sched-run-${r.id}`} className={`${isOpen ? 'sel' : ''}${quiet(r) ? ' quiet' : ''}`} onClick={() => onOpen(isOpen ? undefined : r.id)}>
                  <td className="num"><button type="button" className="link-button" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); onOpen(isOpen ? undefined : r.id); }}>{whenLabel(r.at, now)}</button></td>
                  <td>{TRIGGER[r.trigger]}</td>
                  <td><span className="sched-outcome"><span className={`status-dot ${o.dot}`} />{o.label}</span></td>
                  <td><CheckCell r={r} /></td>
                  {agent && <td><div className="sched-cut">{r.answer ? `“${r.answer}”` : <span className="muted">—</span>}</div></td>}
                  <td className="num muted">{took(r)}</td>
                  <td className="sched-act" onClick={(e) => e.stopPropagation()}>
                    {r.conversationId && <button className={r.outcome === 'waiting' ? 'primary' : undefined} onClick={() => onOpenSession(r.conversationId!)}>{r.outcome === 'waiting' ? 'Answer' : 'Open'}</button>}
                    {r.outcome === 'failed' && <button onClick={onRun}>Retry</button>}
                  </td>
                </tr>
              );
              if (!isOpen) return [row];
              return [row, (
                <tr key={`${r.id}-steps`} className="sched-steps-row">
                  <td colSpan={cols}>
                    <dl className="sched-steps">
                      <dt>Started</dt><dd>{new Date(r.at).toLocaleString()} · {TRIGGER[r.trigger].toLowerCase()}{r.site && ` · ${r.site}`}</dd>
                      {task.check.kind !== 'none' && <><dt>Looked at</dt><dd>{r.checkMs !== undefined && `${(r.checkMs / 1000).toFixed(1)} s · `}<CheckCell r={r} />{r.before !== undefined && r.after !== undefined && r.before !== r.after && !quiet(r) && <span className="muted"> · changed</span>}</dd></>}
                      {agent && r.conversationId && <><dt>Agent</dt><dd>{r.agentMs !== undefined && `${Math.round(r.agentMs / 1000)} s · `}{o.label}{r.answer && <div className="sched-quote">“{r.answer}”</div>}</dd></>}
                      {r.outcome === 'told' && <><dt>Told you</dt><dd>A notification, and this line.</dd></>}
                      {r.error && r.outcome !== 'failed' && <><dt>Error</dt><dd className="error-text">{r.error}</dd></>}
                    </dl>
                    {r.conversationId && <div className="sched-steps-acts"><button className={r.outcome === 'waiting' ? 'primary' : undefined} onClick={() => onOpenSession(r.conversationId!)}>{r.outcome === 'waiting' ? 'Answer in its session' : 'Open its session'}</button></div>}
                  </td>
                </tr>
              )];
            })}
          </tbody>
        </table>
      )}
      {listed.length > page.length && <div className="sched-more"><span className="muted">Showing {page.length} of {listed.length}</span><button onClick={() => setCount(count + PAGE)}>Show more</button></div>}
      <p className="muted sched-note">A run that woke the agent goes on in the task’s session (Open), which shows under Current while it is open, and in the History (its list and its calendar). A task keeps its last 50 runs.</p>
    </section>
  );
}
