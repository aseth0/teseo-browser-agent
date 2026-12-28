// The Agents Panel's Scheduled page (the sidebar's Scheduled): work that starts by itself while the browser is
// open (scheduled/types). Three views: the list, grouped Needs you · On · Off; a task's form (When, What it looks
// at, Then); and a task's page with its runs. A run that woke an agent is a session like any other: Answer and
// Open go to its chat. The background runs them (background/scheduled); nothing here reaches the model.
import { useMemo, useState, type ReactNode } from 'react';
import { agentHasTool, type AgentProfile } from '../../agents/profiles';
import { useToolCatalogState } from '../../ui/Tools';
import { ScheduledCron } from './ScheduledCron';
import { SCHEDULED_CREATE } from '../../scheduled/model-tools';
import { OUTCOME, RunsLane, RunsTable } from './ScheduledRuns';
import { ScheduledTools } from './ScheduledTools';
import { MenuButton } from '../../ui/MenuButton';
import { DEFAULT_AGENT_ID } from '../../agents/builtins';
import { errorText } from '../../core/errors';
import { sendRuntime } from '../../core/runtime';
import { POLICY_LABELS } from '../../core/site-policy';
import { originPattern } from '../../page/permissions';
import type { Project } from '../../projects/store';
import { SCHEDULED_PICK, SCHEDULED_RUN, SCHEDULED_TRY } from '../../scheduled/protocol';
import { checkChip, checkText, cronOf, localAt, onceAt, oncePast, DAY_NAMES, modelChip, taskProblems, untilText, WEEK_ORDER, wherePattern, whenText } from '../../scheduled/schedule';
import { forgetTask, taskStore, waitingTasks } from '../../scheduled/store';
import { DEFAULT_PER_SITE_MINUTES, type Check, type RunMode, type ScheduledTask, type TaskRun, type TaskState, type Then, type Weekday, type When } from '../../scheduled/types';
import { Icon } from '../../ui/chat-icons';
import { Switch } from '../../ui/Collection';
import { MissingAccess } from '../../ui/fields';
import { ago } from './SessionList';

export type ScheduledView = { kind: 'list' } | { kind: 'edit'; id?: string } | { kind: 'task'; id: string };

interface Props {
  view: ScheduledView;
  onView: (v: ScheduledView) => void;
  tasks: ScheduledTask[];
  runs: Record<string, TaskRun[]>;
  states: Record<string, TaskState>;
  now: number;
  agents: AgentProfile[]; // as the pickers offer them (Browser first)
  projects: Project[];
  disabledTools: readonly string[]; // Settings → Tools: what Browser is not offered
  onOpenSession: (conversationId: string) => void;
}


const agentName = (agents: AgentProfile[], id: string | undefined) => agents.find((a) => a.id === (id ?? DEFAULT_AGENT_ID))?.name ?? 'Browser';
const quoteCut = (s: string, n = 90) => `“${s.length > n ? `${s.slice(0, n - 1)}…` : s}”`;

// What it does, in a line.
function whatText(task: ScheduledTask, agents: AgentProfile[]): string {
  const look = checkText(task.check);
  const t = task.then;
  const then = t.kind === 'tell' ? (task.check.kind === 'none' ? 'notifies you' : 'notifies on a change')
    : t.kind === 'agent' ? `${task.check.kind === 'none' ? '' : 'on a change, '}agent “${agentName(agents, t.agentId)}”: ${quoteCut(t.message)}`
    : 'runs a tool (not available yet)';
  return [look, then].filter(Boolean).join(' · ');
}

const changeText = (r: TaskRun) => (r.before !== undefined || r.after !== undefined ? `${r.before ?? '(none)'} → ${r.after ?? '(not found)'}` : '');
// What a run says, in a line.
function runText(r: TaskRun): string {
  if (r.outcome === 'failed') return r.error ?? 'It failed.';
  if (r.outcome === 'no-change') return r.after ?? '(not found)';
  return [changeText(r) && `Changed: ${changeText(r)}`, r.answer && quoteCut(r.answer, 140), r.site].filter(Boolean).join(' · ');
}


const nextText = (task: ScheduledTask, state: TaskState | undefined, now: number) => {
  if (!task.enabled) return '';
  if (task.when.kind === 'start') return 'next: next start';
  if (task.when.kind === 'page') return 'next: when a page opens';
  return state?.nextAt ? `next: ${untilText(state.nextAt - now)}` : '';
};

function Chips({ task }: { task: ScheduledTask }) {
  const look = checkChip(task.check);
  const model = modelChip(task);
  return (
    <span className="sched-chips">
      <span className="sched-chip">{whenText(task.when)}</span>
      {look && <span className="sched-chip tool">{look}</span>}
      <span className={`sched-chip${model.model ? ' llm' : ''}`}>{model.label}</span>
    </span>
  );
}

const runNow = (taskId: string, setNote: (s: string) => void) =>
  void sendRuntime({ type: SCHEDULED_RUN, taskId }).then(
    (r) => setNote(r && 'error' in r ? r.error : ''),
    (e: unknown) => setNote(errorText(e)),
  );

export function ScheduledPage(p: Props) {
  const [note, setNote] = useState('');
  const { view } = p;
  if (view.kind === 'edit') {
    const task = view.id ? p.tasks.find((t) => t.id === view.id) : undefined;
    return <TaskForm key={view.id ?? 'new'} task={task} agents={p.agents} projects={p.projects} disabledTools={p.disabledTools} onDone={(saved) => p.onView(saved ? { kind: 'task', id: saved } : view.id ? { kind: 'task', id: view.id } : { kind: 'list' })} />;
  }
  if (view.kind === 'task') {
    const task = p.tasks.find((t) => t.id === view.id);
    if (task) return <TaskPage task={task} agents={p.agents} runs={p.runs[task.id] ?? []} state={p.states[task.id]} now={p.now} note={note} setNote={setNote} onView={p.onView} onOpenSession={p.onOpenSession} />;
  }
  return <TaskList {...p} note={note} setNote={setNote} />;
}

function TaskList({ tasks, runs, states, now, agents, onView, onOpenSession, note, setNote }: Props & { note: string; setNote: (s: string) => void }) {
  const waiting = new Set(waitingTasks(tasks, runs).map((t) => t.id));
  const on = tasks.filter((t) => t.enabled && !waiting.has(t.id));
  const off = tasks.filter((t) => !t.enabled && !waiting.has(t.id));
  const row = (t: ScheduledTask) => {
    const last = runs[t.id]?.[0];
    const waits = waiting.has(t.id);
    const o = last && OUTCOME[last.outcome];
    return (
      <li key={t.id} className={`sched-task${waits ? ' needs' : ''}${t.enabled ? '' : ' off'}`} aria-label={t.name}>
        <span className="sched-icon" aria-hidden>{t.icon || '⏱'}</span>
        <div className="sched-main">
          <button className="link-button sched-name" onClick={() => onView({ kind: 'task', id: t.id })}>{t.name}</button>
          <div className="sched-what muted">{waits && last ? runText(last) : whatText(t, agents)}</div>
        </div>
        <Chips task={t} />
        <div className="sched-status">
          {o ? <><span className={`status-dot ${o.dot}`} /> {o.label} · {ago(last.at, now)}</> : <span className="muted">Not run yet</span>}
          <div className="muted">{last?.outcome === 'failed' ? last.error : nextText(t, states[t.id], now)}</div>
        </div>
        <div className="sched-acts">
          {waits && last?.conversationId ? <button className="primary" onClick={() => onOpenSession(last.conversationId!)}>Answer</button> : <button onClick={() => runNow(t.id, setNote)}>Run now</button>}
          {!waits && states[t.id]?.conversationId && <button onClick={() => onOpenSession(states[t.id]!.conversationId!)} title="Its session: every run that woke its agent, and where you talk with it">{last?.outcome === 'working' ? 'Watch' : 'Session'}</button>}
          <Switch checked={t.enabled} label={`${t.name}: on`} title={t.enabled ? 'On: it runs' : 'Off: it does not run'} onChange={(enabled) => void taskStore.update(t.id, { enabled })} />
        </div>
      </li>
    );
  };
  const group = (name: string, list: ScheduledTask[]) => list.length > 0 && (
    <section className="sched-group" aria-label={name}>
      <h2 className="sched-group-head">{name}</h2>
      <ul className="sched-tasks">{list.map(row)}</ul>
    </section>
  );
  return (
    <div className="overview sched-page">
      <div className="projects-page-top">
        <h1><Icon name="scheduled" size={16} /> Scheduled</h1>
        {tasks.length > 0 && <span className="sched-chip">{tasks.length} {tasks.length === 1 ? 'task' : 'tasks'} · {tasks.filter((t) => t.enabled).length} on</span>}
        <span className="spacer" />
        <button className="primary" onClick={() => onView({ kind: 'edit' })}><Icon name="newChat" size={13} /> New task</button>
      </div>
      <p className="muted sched-lead">Work that starts by itself: once, at the times of a cron line, when the browser starts, or when a page opens. A task may just check something, and only wake an agent when there is news; the agent goes on in the task’s own session, where you can talk with it.</p>
      {note && <div className="msg" role="status">{note}</div>}
      {!tasks.length ? <p className="empty muted">No tasks yet.</p> : (
        <>
          {group('Needs you', tasks.filter((t) => waiting.has(t.id)))}
          {group('On', on)}
          {group('Off', off)}
          <p className="muted sched-note">Reading a row: when it runs · what it looks at (<span className="sched-chip tool">page</span> or <span className="sched-chip tool">HTTP</span>, no model spent) · whether an agent is woken (<span className="sched-chip llm">agent</span> always, <span className="sched-chip llm">→ agent</span> only on a change). A task that waits for you also counts on the badge beside Scheduled and on Home.</p>
        </>
      )}
    </div>
  );
}

function TaskPage({ task, agents, runs, state, now, note, setNote, onView, onOpenSession }: { task: ScheduledTask; agents: AgentProfile[]; runs: TaskRun[]; state: TaskState | undefined; now: number; note: string; setNote: (s: string) => void; onView: (v: ScheduledView) => void; onOpenSession: (id: string) => void }) {
  const [open, setOpen] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const waiting = runs.find((r) => r.outcome === 'waiting' && r.conversationId);
  const next = !task.enabled ? (task.when.kind === 'once' && oncePast(task.when, now) ? 'its time has passed: Edit gives it a new date' : '') : task.when.kind === 'start' ? 'runs at the next browser start' : task.when.kind === 'page' ? 'runs when one of its pages opens' : nextText(task, state, now).replace(/^next: /, 'next run ');
  const remove = async () => {
    await taskStore.remove(task.id);
    await forgetTask(task.id);
    onView({ kind: 'list' });
  };
  // A tick on the lane opens its row, in sight.
  const pick = (id: string) => {
    setOpen(id);
    requestAnimationFrame(() => document.getElementById(`sched-run-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const look = checkText(task.check);
  return (
    <div className="overview sched-page">
      <div className="sched-task-head">
        <button className="icon-button" onClick={() => onView({ kind: 'list' })} title="Every scheduled task" aria-label="Back to Scheduled"><Icon name="back" size={14} /></button>
        <span className="sched-task-ico" aria-hidden>{task.icon || '⏱'}</span>
        <div className="sched-task-title">
          <h1>{task.name}</h1>
          <div className="muted">
            <span className={`sched-pill ${waiting ? 'warn' : task.enabled ? 'on' : 'off'}`}>{waiting ? 'Needs you' : task.enabled ? 'On' : 'Off'}</span>
            {next && <span> {next}</span>}
          </div>
        </div>
        <span className="spacer" />
        {waiting && <button className="primary" onClick={() => onOpenSession(waiting.conversationId!)}>Answer</button>}
        {!waiting && state?.conversationId && <button onClick={() => onOpenSession(state.conversationId!)} title="Every run that woke its agent, and where you talk with it">Open its session</button>}
        <button onClick={() => runNow(task.id, setNote)}>Run now</button>
        <button onClick={() => onView({ kind: 'edit', id: task.id })}>Edit</button>
        {deleting ? <><button className="danger" onClick={() => void remove().catch((e: unknown) => setNote(errorText(e)))}>Delete it</button><button onClick={() => setDeleting(false)}>Keep it</button></> : <MenuButton label="More" items={[{ label: 'Delete…', onSelect: () => setDeleting(true) }]} title="Delete it (its session stays in the history)" />}
        <Switch checked={task.enabled} label={`${task.name}: on`} onChange={(enabled) => void taskStore.update(task.id, { enabled })} />
      </div>
      <div className="sched-recipe">
        <span>When <b>{whenText(task.when)}</b>{task.when.kind === 'cron' && <> <code>{task.when.cron}</code></>}</span>
        {look && <span>Looks at <b>{look}</b></span>}
        <span>Then <b>{task.then.kind === 'agent' ? `${agentName(agents, task.then.agentId)}${task.then.mode === 'ask' ? ', asks before acting' : task.then.mode === 'auto' ? ', acts without asking' : ', only reads'}` : task.then.kind === 'tell' ? 'tells you' : 'runs a tool'}</b>{task.then.kind === 'agent' && task.then.tools && <> <span className="sched-tag">{task.then.tools.length} {task.then.tools.length === 1 ? 'tool' : 'tools'} chosen</span></>}</span>
      </div>
      {note && <div className="msg" role="status">{note}</div>}
      <RunsLane task={task} runs={runs} state={state} now={now} picked={open} onPick={pick} />
      <RunsTable task={task} runs={runs} now={now} open={open} onOpen={setOpen} onRun={() => runNow(task.id, setNote)} onOpenSession={onOpenSession} />
    </div>
  );
}

// A card of a step: picked or not.
function Card({ on, title, about, onPick, disabled, children }: { on: boolean; title: string; about: string; onPick: () => void; disabled?: boolean; children?: ReactNode }) {
  return (
    <div className={`sched-card${on ? ' on' : ''}${disabled ? ' disabled' : ''}`}>
      <label><input type="radio" checked={on} disabled={disabled} onChange={onPick} /> <b>{title}</b></label>
      <span className="muted">{about}</span>
      {on && children}
    </div>
  );
}

const newTask = (): ScheduledTask => ({ id: crypto.randomUUID(), enabled: true, name: '', when: { kind: 'cron', cron: '0 9 * * 1-5' }, check: { kind: 'none' }, then: { kind: 'tell' }, createdAt: Date.now() });

type WhenCard = 'start' | 'cron' | 'once' | 'page';
const whenCard = (w: When): WhenCard => (w.kind === 'start' || w.kind === 'page' || w.kind === 'once' ? w.kind : 'cron');

function TaskForm({ task, agents, projects, disabledTools, onDone }: { task?: ScheduledTask; agents: AgentProfile[]; projects: Project[]; disabledTools: readonly string[]; onDone: (saved?: string) => void }) {
  const catalog = useToolCatalogState();
  // An older timed task (Every…, days at a time) shows as its cron line: only Cron is offered now.
  const [draft, setDraft] = useState<ScheduledTask>(() => {
    if (!task) return newTask();
    const cron = task.when.kind === 'every' || task.when.kind === 'weekly' ? cronOf(task.when) : undefined;
    return cron ? { ...task, when: { kind: 'cron', cron } } : task;
  });
  const [error, setError] = useState('');
  const [tried, setTried] = useState<string>();
  const set = (patch: Partial<ScheduledTask>) => setDraft((d) => ({ ...d, ...patch }));
  const { when, check, then } = draft;
  const setWhen = (w: When) => set({ when: w });
  const setCheck = (c: Check) => {
    set({ check: c });
    setTried(undefined);
  };
  const setThen = (t: Then) => set({ then: t });
  // A once task's date: a new one (or a changed one) that has passed cannot be scheduled; one that already ran
  // and is kept as it was saves the task off.
  const newDate = when.kind === 'once' && JSON.stringify(when) !== JSON.stringify(task?.when);
  const problems = [...taskProblems(draft), ...(newDate && oncePast(when, Date.now()) && onceAt(when.at) !== undefined ? ['That time has passed: choose a later one.'] : [])];
  const card = whenCard(when);
  const days: Weekday[] = when.kind === 'start' ? (when.days ?? []) : [];
  const toggleDay = (d: Weekday) => {
    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
    setWhen({ kind: 'start', ...(next.length && next.length < 7 && { days: next }) });
  };

  // The sites it needs: the page or the address it reads, the sites a page opens on.
  const origins = useMemo(() => {
    const out: string[] = [];
    const url = check.kind === 'page' ? check.url : check.kind === 'http' ? check.url : undefined;
    try {
      if (url?.trim()) out.push(originPattern(url.trim()));
    } catch {
      // not a URL yet
    }
    if (when.kind === 'page') out.push(...when.where.map(wherePattern).filter((w) => /^(\*|https?):\/\/[^*/]+\//.test(w)));
    return out;
  }, [check, when]);

  const agent = then.kind === 'agent' ? (agents.find((a) => a.id === (then.agentId ?? DEFAULT_AGENT_ID)) ?? agents[0]) : undefined;
  // The agent's own tools, as a chat offers them (Browser: what is on in Settings → Tools; another agent: those it
  // has): what it may use at first (ScheduledTools).
  const offered = useMemo(() => catalog.tools.filter((t) => t.source !== 'user' && !t.name.startsWith('tools.')), [catalog.tools]);
  // Its own, but scheduled.create: a run of a task does not schedule tasks unless the user adds that tool here.
  const ownNames = useMemo(() => (!agent ? [] : offered.filter((t) => t.name !== SCHEDULED_CREATE && (agent.id === DEFAULT_AGENT_ID ? !disabledTools.includes(t.name) : agentHasTool(agent, t.name))).map((t) => t.name)), [agent, offered, disabledTools]);

  const save = async (andRun: boolean) => {
    setError('');
    if (problems.length) return setError(problems[0]!);
    const clean: ScheduledTask = { ...draft, name: draft.name.trim(), ...(when.kind === 'once' && { enabled: newDate || (draft.enabled && !oncePast(when, Date.now())) }), ...(when.kind === 'page' && { when: { ...when, where: when.where.map(wherePattern).filter(Boolean) } }) };
    try {
      await taskStore.save(clean);
      if (andRun) await sendRuntime({ type: SCHEDULED_RUN, taskId: clean.id });
      onDone(clean.id);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const tryCheck = async () => {
    setTried('Checking…');
    const r = await sendRuntime({ type: SCHEDULED_TRY, check }).catch((e: unknown) => ({ error: errorText(e) }));
    setTried(!r ? 'No answer.' : 'error' in r ? r.error : `Now: ${r.value ?? '(not found)'} · checked a moment ago`);
    if (r && 'path' in r && r.path && check.kind === 'page') setCheck({ ...check, path: r.path });
  };
  const pick = async () => {
    if (check.kind !== 'page' || !check.url?.trim()) return setTried('Give the page its address first.');
    setTried('Click the text on the page…');
    const r = await sendRuntime({ type: SCHEDULED_PICK, url: check.url.trim() }).catch((e: unknown) => ({ error: errorText(e) }));
    if (!r || 'cancelled' in r) return setTried('Nothing picked.');
    if ('error' in r) return setTried(r.error);
    setCheck({ ...check, find: r.path, css: true, path: r.path });
    setTried(`Now: ${r.text} · ${r.element}`);
  };

  return (
    <div className="overview sched-page sched-form">
      <div className="projects-page-top"><h1>{task ? `Edit “${task.name}”` : 'New task'}</h1></div>
      <p className="muted sched-lead">Three questions: when, what it looks at, and what happens then.</p>
      <div className="sched-row"><label htmlFor="sched-name">Name</label><input id="sched-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Price of the standing desk" /><input className="sched-emoji" aria-label="Icon" value={draft.icon ?? ''} onChange={(e) => set({ icon: e.target.value.slice(0, 4) || undefined })} placeholder="⏱" /></div>

      <section className="sched-step" aria-label="When">
        <span className="sched-num">1</span>
        <div>
          <h3>When</h3>
          <p className="muted">Only while the browser is open. A timed run missed while it was closed happens once at the next start.</p>
          <div className="sched-cards">
            <Card on={card === 'cron'} title="Cron" about="Any times, as a cron line: weekdays at 9, every 15 minutes in office hours…" onPick={() => setWhen({ kind: 'cron', cron: '0 9 * * 1-5' })} />
            <Card on={card === 'once'} title="Once" about="At a date and time; then it turns itself off, and stays here with its run." onPick={() => setWhen({ kind: 'once', at: localAt(Date.now() + 3_600_000).replace(/:\d\d$/, ':00') })}>
              {when.kind === 'once' && <div className="sched-row"><input type="datetime-local" aria-label="Date and time" value={when.at} onChange={(e) => setWhen({ kind: 'once', at: e.target.value })} /></div>}
            </Card>
            <Card on={card === 'start'} title="When the browser starts" about="Once per start, after a short wait for the tabs to load; only on the days picked (none: every day)." onPick={() => setWhen({ kind: 'start' })}>
              {when.kind === 'start' && (
                <div className="sched-row sched-days" role="group" aria-label="Days">
                  {WEEK_ORDER.map((d) => <button type="button" key={d} className="toggle" aria-pressed={days.includes(d)} onClick={() => toggleDay(d)}>{DAY_NAMES[d]}</button>)}
                </div>
              )}
            </Card>
            <Card on={card === 'page'} title="When a page opens" about="On the sites you choose, as a page widget action on page load does." onPick={() => setWhen({ kind: 'page', where: [], perSiteMinutes: DEFAULT_PER_SITE_MINUTES })}>
              {when.kind === 'page' && (
                <>
                  <div className="sched-row"><input aria-label="Sites" value={when.where.join(', ')} placeholder="shop.example.com/*" onChange={(e) => setWhen({ ...when, where: e.target.value.split(',').map((s) => s.trim()) })} /></div>
                  <div className="sched-row muted">At most once every <input type="number" min={1} aria-label="Minutes per site" value={when.perSiteMinutes} onChange={(e) => setWhen({ ...when, perSiteMinutes: Number(e.target.value) })} /> min per site</div>
                </>
              )}
            </Card>
          </div>
          {when.kind === 'cron' && <div className="sched-box"><ScheduledCron line={when.cron} onLine={(cron) => setWhen({ kind: 'cron', cron })} /></div>}
        </div>
      </section>

      <section className="sched-step" aria-label="What it looks at">
        <span className="sched-num">2</span>
        <div>
          <h3>What it looks at <span className="muted">· optional, no model spent</span></h3>
          <p className="muted">A check. With one, the rest only happens when its answer changes (or stops matching).</p>
          <div className="sched-cards">
            <Card on={check.kind === 'none'} title="Nothing" about="Go straight to step 3 every time." onPick={() => setCheck({ kind: 'none' })} />
            <Card on={check.kind === 'page'} title="A web page" about="A text of the page, found as the agent finds it." onPick={() => setCheck({ kind: 'page', url: '', find: '', tab: 'background' })} />
            <Card on={check.kind === 'http'} title="An HTTP answer" about="Its status, or a part of its body." onPick={() => setCheck({ kind: 'http', url: '', read: 'status' })} />
          </div>
          {check.kind === 'page' && (
            <div className="sched-box">
              <div className="sched-row"><label>Page</label><input aria-label="Page" value={check.url ?? ''} placeholder={when.kind === 'page' ? 'Empty: the page that opened' : 'https://shop.example.com/desks/standing-140'} onChange={(e) => setCheck({ ...check, url: e.target.value })} /></div>
              <div className="sched-row"><label>Watch</label><input aria-label="Watch" value={check.find} placeholder="the price beside Add to cart" onChange={(e) => setCheck({ ...check, find: e.target.value, path: undefined })} />
                <label title="It is a CSS selector, not words"><input type="checkbox" checked={!!check.css} onChange={(e) => setCheck({ ...check, css: e.target.checked || undefined })} /> CSS</label>
                <button onClick={() => void pick()} disabled={!check.url?.trim()} title="On the tab open at that page">Pick on the page…</button></div>
              <div className="sched-row"><label>Opened</label><select aria-label="Opened" value={check.tab} onChange={(e) => setCheck({ ...check, tab: e.target.value as 'background' | 'open' })}><option value="background">in a tab in the background, closed after</option><option value="open">in a tab I already have open</option></select></div>
              <div className="sched-row"><label>Expects</label><input aria-label="Expects" value={check.expect ?? ''} placeholder="Optional: goes on once the text no longer has this" onChange={(e) => setCheck({ ...check, expect: e.target.value || undefined })} /></div>
              <div className="sched-row muted"><button onClick={() => void tryCheck()} disabled={!check.url?.trim() || !check.find.trim()}>Check now</button>{tried && <span role="status">{tried}</span>}</div>
            </div>
          )}
          {check.kind === 'http' && (
            <div className="sched-box">
              <div className="sched-row"><label>GET</label><input aria-label="Address" value={check.url} placeholder="https://status.example.com/health" onChange={(e) => setCheck({ ...check, url: e.target.value })} /></div>
              <div className="sched-row"><label>Reads</label><select aria-label="Reads" value={check.read} onChange={(e) => setCheck({ ...check, read: e.target.value as 'status' | 'body' })}><option value="status">its status</option><option value="body">its body</option></select>
                {check.read === 'body' && <input aria-label="Part" value={check.part ?? ''} placeholder="$.status, or a regular expression" onChange={(e) => setCheck({ ...check, part: e.target.value || undefined })} />}</div>
              <div className="sched-row"><label>Expects</label><input aria-label="Expects" value={check.expect ?? ''} placeholder="Optional: 200, ok…" onChange={(e) => setCheck({ ...check, expect: e.target.value || undefined })} /></div>
              <div className="sched-row muted"><button onClick={() => void tryCheck()} disabled={!check.url.trim()}>Check now</button>{tried && <span role="status">{tried}</span>}</div>
            </div>
          )}
          {origins.length > 0 && <MissingAccess origins={origins} say={(m) => `It needs access to ${m.join(', ')}.`} />}
        </div>
      </section>

      <section className="sched-step" aria-label="Then">
        <span className="sched-num">3</span>
        <div>
          <h3>Then</h3>
          <p className="muted">What happens on a change (with no check: every time).</p>
          <div className="sched-cards">
            <Card on={then.kind === 'tell'} title="Tell me" about="A notification and a line in its log. No model." onPick={() => setThen({ kind: 'tell' })} />
            <Card on={then.kind === 'agent'} title="Ask an agent" about="Its session goes on with your message and what changed." onPick={() => setThen({ kind: 'agent', message: '', mode: 'ask' })} />
            <Card on={false} disabled title="Run a tool" about="One of your custom tools, with what changed. Not yet." onPick={() => undefined} />
          </div>
          {then.kind === 'agent' && (
            <div className="sched-box">
              <div className="sched-row">
                <label>Agent</label>
                <select aria-label="Agent" value={then.agentId ?? DEFAULT_AGENT_ID} onChange={(e) => setThen({ ...then, agentId: e.target.value === DEFAULT_AGENT_ID ? undefined : e.target.value, tools: undefined })}>
                  {agents.map((a) => <option key={a.id} value={a.id}>{a.icon ? `${a.icon} ` : ''}{a.name}</option>)}
                </select>
                <label>In</label>
                <select aria-label="Project" value={then.projectId ?? ''} onChange={(e) => setThen({ ...then, projectId: e.target.value || undefined })}>
                  <option value="">No project</option>
                  {projects.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
                </select>
              </div>
              <div className="sched-row"><textarea aria-label="Message" rows={3} value={then.message} placeholder={check.kind === 'none' ? 'Summarize what is new in my news tabs since yesterday.' : 'It changed from {before} to {after}. Tell me what that means.'} onChange={(e) => setThen({ ...then, message: e.target.value })} /></div>
              {check.kind !== 'none' && <p className="muted sched-hint">{'{before}'} and {'{after}'} are what the check read before and now.</p>}
              <div className="sched-row">
                <label>It may</label>
                <select aria-label="It may" value={then.mode} onChange={(e) => setThen({ ...then, mode: e.target.value as RunMode })}>
                  <option value="read-only">{POLICY_LABELS['read-only']}</option>
                  <option value="ask">{POLICY_LABELS.ask} (waits for me)</option>
                  <option value="auto">{POLICY_LABELS.auto}</option>
                </select>
              </div>
              <ScheduledTools catalog={catalog} agentName={agent?.name ?? 'Its agent'} own={ownNames} picked={then.tools} onPick={(tools) => setThen({ ...then, tools })} />
              <p className="muted sched-hint">Every run goes on in the same session; the agent gets the last two runs of it.</p>
            </div>
          )}
        </div>
      </section>

      {error && <div className="msg error" role="alert">{error}</div>}
      <div className="sched-foot">
        <button onClick={() => onDone()}>Cancel</button>
        <span className="spacer" />
        <button onClick={() => void save(true)} title="Saves it and runs it once now">{task ? 'Save and run now' : 'Create and run now'}</button>
        <button className="primary" onClick={() => void save(false)}>{task ? 'Save' : 'Create'}</button>
      </div>
    </div>
  );
}
