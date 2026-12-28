// When → Cron in a scheduled task's form: the line, its five fields one by one (either can be edited), what it
// means in words and its next runs, or what is wrong with it; lines to start from, and how a field is written.
import { useMemo } from 'react';
import { CRON_EXAMPLES, cronProblem, cronText, nextCronRuns, parseCron } from '../../scheduled/cron';

const FIELDS = ['minute', 'hour', 'day of month', 'month', 'day of week'];

const runLabel = (at: number, now: number) => {
  const d = new Date(at);
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const today = new Date(now).setHours(0, 0, 0, 0);
  const days = Math.floor((new Date(at).setHours(0, 0, 0, 0) - today) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(days > 300 && { year: 'numeric' }) })} ${time}`;
};

export function ScheduledCron({ line, onLine }: { line: string; onLine: (line: string) => void }) {
  const parsed = useMemo(() => parseCron(line), [line]);
  const problem = useMemo(() => cronProblem(line), [line]);
  const now = Date.now();
  const runs = useMemo(() => ('error' in parsed || problem ? [] : nextCronRuns(parsed, now, 4)), [parsed, problem, now]);
  // The fields as written; an @macro shows the line it stands for.
  const fields = 'error' in parsed ? [...line.trim().split(/\s+/), '', '', '', '', ''].slice(0, 5) : parsed.fields;
  const setField = (i: number, value: string) => onLine(fields.map((f, j) => (j === i ? value.trim() || '*' : f || '*')).join(' '));
  return (
    <div className="sched-cron">
      <div className="sched-row"><input className="sched-cron-line" aria-label="Cron line" value={line} spellCheck={false} onChange={(e) => onLine(e.target.value)} placeholder="0 9 * * 1-5" /></div>
      <div className="sched-cron-fields">
        {FIELDS.map((name, i) => (
          <label key={name}><input aria-label={`Cron ${name}`} value={fields[i] ?? ''} spellCheck={false} onChange={(e) => setField(i, e.target.value)} /><small>{name}</small></label>
        ))}
      </div>
      {problem ? (
        <p className="sched-cron-error" role="alert">{problem}</p>
      ) : (
        !('error' in parsed) && (
          <div className="sched-cron-says" aria-label="What it means">
            <b>{cronText(parsed)}.</b>
            <ol aria-label="Next runs">{runs.map((t) => <li key={t}>{runLabel(t, now)}</li>)}</ol>
          </div>
        )
      )}
      <div className="sched-row sched-cron-examples"><span className="muted">Start from:</span>{CRON_EXAMPLES.map((e) => <button type="button" key={e.line} onClick={() => onLine(e.line)} title={e.line}>{e.label}</button>)}</div>
      <p className="muted sched-hint">Each field: <code>*</code> any · <code>1,15</code> a list · <code>8-18</code> a range · <code>*/15</code> a step. Days 0–6 from Sunday (7 is Sunday too) or <code>mon</code>…<code>sun</code>; months <code>jan</code>…<code>dec</code>; <code>@daily</code>, <code>@weekly</code>… too. Local time; once every 5 minutes at most.</p>
    </div>
  );
}
