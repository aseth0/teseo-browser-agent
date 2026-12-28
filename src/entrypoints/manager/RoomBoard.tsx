// A room's board as the Agents Panel draws it (rooms/board): Channel · Both · Board · Panel · Moderator's chat in the room's View menu
// (on Board a dot per task, what needs you), and the pane beside the room's channel, or alone: the room's agents and what each is on, its
// tasks by state, and a task's drawer (what it was asked, its answer, the comments, its agent's session), where
// the user comments on it, gives it to another agent (or the same again) or stops it.
import { useEffect, useState } from 'react';
import { withSaid } from '../../rooms/ask';
import { withGivenTo } from '../../rooms/tools';
import { roomAgents } from '../../rooms/moderator';
import { USER, changeBoard, isOpen, withUserStopped } from '../../rooms/board';
import type { AgentProfile } from '../../agents/profiles';
import { BRIEF_FIELDS, BRIEF_LABELS } from '../../agents/brief';
import { stripMarks } from '../../core/model-texts';
import { MODERATOR_ICON } from '../../rooms/moderator';
import { currentRound, isSettled, taskLabel, type Board, type RoomTask } from '../../rooms/board';
import type { Room } from '../../rooms/store';
import { DEFAULT_VIEW, type BoardColumn, type RoomOpens, type RoomViewPrefs } from '../../rooms/views';
import { panelRowOf, type Row } from '../../manager/rows';
import { Icon } from '../../ui/chat-icons';
import { AgentFace } from './RoomParts';
import type { CardAnswer } from '../../manager/protocol';
import type { Confirmation } from '../sidepanel/agent-state';
import { AskingCards } from '../sidepanel/started-under';

// How a task is shown: its stored state, or waiting for you while its agent's row waits for you.
export type TaskShown = RoomTask['state'] | 'waiting';
export const taskShown = (t: RoomTask, rows: Row[]): TaskShown => {
  const row = t.state === 'working' && t.row ? rows.find((r) => r.key === t.row) : undefined;
  return row && panelRowOf(row).state === 'waiting' ? 'waiting' : t.state;
};

export const STATE_LABEL: Record<TaskShown, string> = { pending: 'To do', working: 'Working', waiting: 'Needs you', done: 'Done', failed: 'Failed', stopped: 'Stopped', cancelled: 'Cancelled', declined: 'Declined', blocked: 'Blocked' };
const COLUMNS: { key: BoardColumn; title: string; states: TaskShown[] }[] = [
  { key: 'todo', title: 'To do', states: ['pending'] },
  { key: 'working', title: 'Working', states: ['waiting', 'blocked', 'working'] },
  { key: 'done', title: 'Done', states: ['done'] },
  { key: 'ended', title: 'Ended', states: ['declined', 'failed', 'stopped', 'cancelled'] },
];

// Folded once the user writes again: a task of an earlier message that has nothing more to do.
export const isFolded = (t: RoomTask, board: Board) => t.round < currentRound(board) && isSettled(t) && t.state !== 'blocked';

export const needYou = (board: Board | undefined, rows: Row[]) => (board?.tasks ?? []).filter((t) => ['waiting', 'blocked'].includes(taskShown(t, rows))).length;

// The board's tasks of now: those cancelled, and those of an earlier message folded away, left out.
export const tasksNow = (board: Board | undefined) => (board?.tasks ?? []).filter((t) => t.state !== 'cancelled' && !isFolded(t, board!));

// A dot per task of now, by its state (the room's bar, and the room in the sidebar).
export function RoomDots({ board, rows }: { board?: Board; rows: Row[] }) {
  const tasks = tasksNow(board);
  return tasks.length > 0 ? (
    <span className="room-dots" aria-hidden="true">
      {tasks.map((t) => <span key={t.n} className={`room-dot is-${taskShown(t, rows)}`} />)}
    </span>
  ) : null;
}

// How a room is shown: its channel (RoomChannel), its board, or both side by side; its Panel (the room at a
// glance); or its moderator's own chat.
export type RoomView = RoomOpens;

export const VIEW_NAMES: Record<RoomView, string> = { channel: 'Channel', both: 'Both', board: 'Board', panel: 'Panel', conversation: "Moderator's chat" };

// On the room's bar, by its View menu: a dot per task by its state, and how many need you (else how many are done).
export function RoomStatus({ board, rows }: { board?: Board; rows: Row[] }) {
  const tasks = tasksNow(board);
  const need = needYou(board, rows);
  const done = tasks.filter((t) => t.state === 'done').length;
  if (!tasks.length) return null;
  return (
    <span className="room-status" title="Its tasks of now">
      <RoomDots board={board} rows={rows} />
      {need > 0 ? <span className="room-need">{need} {need === 1 ? 'needs' : 'need'} you</span> : <span className="room-count">{done}/{tasks.length} done</span>}
    </span>
  );
}

function TaskCard({ task, shown, selected, compact, onPick }: { task: RoomTask; shown: TaskShown; selected: boolean; compact?: boolean; onPick: () => void }) {
  if (compact) return (
    <button className={`room-task compact${selected ? ' selected' : ''}`} onClick={onPick} aria-current={selected || undefined} title={`#${task.n} ${task.title} · ${task.agentName} · ${STATE_LABEL[shown]}`}>
      <span className={`room-dot is-${shown}`} aria-hidden="true" />
      <span className="room-task-title"><span className="room-task-n">#{task.n}</span> {task.title}</span>
      {(shown === 'waiting' || shown === 'blocked') && <span className="room-need">{shown === 'waiting' ? 'needs you' : 'blocked'}</span>}
      <span className="room-task-agent">{task.agentName}</span>
    </button>
  );
  return (
    <button className={`room-task${selected ? ' selected' : ''}`} onClick={onPick} aria-current={selected || undefined}>
      <span className="room-task-title"><span className="room-task-n">#{task.n}</span> {task.title}</span>
      <span className="room-task-meta">
        <span className={`room-dot is-${shown}`} aria-hidden="true" />
        {task.agentName}
        {shown === 'waiting' && <span className="room-need">needs you</span>}
        {shown === 'blocked' && <span className="room-need">blocked</span>}
        {shown === 'declined' && <span className="muted">declined</span>}
        {task.comments.length > 0 && <span className="room-task-comments" title={`${task.comments.length} comments`}><Icon name="comment" size={12} /> {task.comments.length}</span>}
      </span>
    </button>
  );
}

export const USER_NAME = 'The user'; // a comment of the user's, as the agents read who wrote it

// What the user does to a task from its drawer; each says why it could not (else undefined).
export function boardActions(room: Room, agents: readonly AgentProfile[]) {
  const members = roomAgents(room, agents);
  const run = (change: (b: Board) => Board) =>
    changeBoard(room.id, (b) => ({ board: change(b), result: undefined })).then(
      () => undefined,
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    );
  return {
    comment: (n: number, said: string) => run((b) => withSaid(b, n, { id: USER, name: USER_NAME }, said, members, room.limits)?.board ?? b),
    give: (n: number, agentId: string) => {
      const agent = members.find((a) => a.id === agentId);
      return agent ? run((b) => withGivenTo(b, n, agent)) : Promise.resolve('That agent is not in the room any more.');
    },
    stop: (n: number) => run((b) => withUserStopped(b, n)),
  };
}

function TaskActions({ task, shown, room, agents, canStop, onStop }: { task: RoomTask; shown: TaskShown; room: Room; agents: AgentProfile[]; canStop: boolean; onStop: () => void }) {
  const [said, setSaid] = useState('');
  const [to, setTo] = useState(task.agentId);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const act = boardActions(room, agents);
  const members = roomAgents(room, agents);
  const done = (p: Promise<string | undefined>, after?: () => void) => {
    setBusy(true);
    void p.then((e) => {
      setBusy(false);
      setError(e);
      if (!e) after?.();
    });
  };
  const at = isOpen(task) && task.state !== 'pending';
  return (
    <div className="room-actions">
      <form className="room-comment-form" onSubmit={(e) => { e.preventDefault(); if (said.trim()) done(act.comment(task.n, said.trim()), () => setSaid('')); }}>
        <textarea value={said} rows={2} aria-label={`Comment on #${task.n}`} placeholder={`To ${task.agentName}${at ? ', between two of its steps' : ''}; @name reaches another agent`}
          onChange={(e) => setSaid(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <button type="submit" disabled={busy || !said.trim()}>Comment</button>
      </form>
      <div className="room-action-row">
        <label>Give to
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {members.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            {!members.some((a) => a.id === task.agentId) && <option value={task.agentId} disabled>{task.agentName}</option>}
          </select>
        </label>
        <button disabled={busy || !members.some((a) => a.id === to)} onClick={() => done(act.give(task.n, to))}
          title={to === task.agentId ? 'Its agent starts it again, from the start' : 'That agent starts it from the start'}>
          {to === task.agentId ? 'Start again' : 'Give'}
        </button>
        {(isOpen(task) || shown === 'blocked' || shown === 'waiting') && <button className="danger" disabled={busy} onClick={() => { onStop(); done(act.stop(task.n)); }} title={canStop ? 'Stop its agent' : 'Take it back'}>Stop</button>}
      </div>
      {error && <p className="room-action-error" role="alert">{error}</p>}
    </div>
  );
}

function TaskDrawer({ task, shown, board, room, agents, canOpen, asks, onAnswer, onOpen, onStop, onClose }: { task: RoomTask; shown: TaskShown; board: Board; room: Room; agents: AgentProfile[]; canOpen: boolean; asks: Confirmation[]; onAnswer: (answer: CardAnswer) => void; onOpen: () => void; onStop: () => void; onClose: () => void }) {
  const round = board.rounds.find((r) => r.n === task.round);
  return (
    <aside className="room-drawer" aria-label={`Task ${taskLabel(task)}`}>
      <div className="room-drawer-head">
        <b>Task #{task.n}</b>
        <span className={`room-state is-${shown}`}>{STATE_LABEL[shown]}</span>
        <button className="icon-button" onClick={onClose} title="Close the task" aria-label="Close the task"><Icon name="close" size={15} /></button>
      </div>
      <div className="room-drawer-body">
        <h3>{task.title}</h3>
        <p className="room-drawer-line">
          {task.agentName}
          {task.reassigned > 0 && <span className="muted"> · given to another {task.reassigned}×</span>}
          {task.replies > 0 && <span className="muted"> · woken by comments {task.replies}×</span>}
          {canOpen && <button className="room-open" onClick={onOpen}><Icon name="goTo" size={13} /> Open its session</button>}
        </p>
        {asks.length > 0 ? (
          <AskingCards agent={task.agentName} confirmations={asks} send={onAnswer} />
        ) : shown === 'waiting' && (
          <p className="room-asks" role="status">
            {task.agentName} asks you something: answer it in its session.
            {canOpen && <button onClick={onOpen}><Icon name="goTo" size={13} /> Answer</button>}
          </p>
        )}
        {round && <p className="room-drawer-for muted">For: “{round.userMessage}”</p>}
        {BRIEF_FIELDS.map((k) => task.brief[k] && (
          <section key={k} className="room-drawer-section"><h4>{BRIEF_LABELS[k]}</h4><p>{task.brief[k]}</p></section>
        ))}
        {task.reason && (task.state === 'declined' || task.state === 'blocked') && <section className="room-drawer-section"><h4>{task.state === 'declined' ? 'Declined because' : 'Blocked on'}</h4><p>{stripMarks(task.reason)}</p></section>}
        {task.proposal && task.state === 'declined' && <section className="room-drawer-section"><h4>It proposes</h4><p>{stripMarks(task.proposal)}</p></section>}
        {task.answer !== undefined && <section className="room-drawer-section"><h4>Answer</h4><p className="room-answer">{stripMarks(task.answer) || '(no answer)'}</p></section>}
        <section className="room-drawer-section">
          <h4>Comments</h4>
          {task.comments.length ? (
            <ul className="room-comments">
              {task.comments.map((c) => <li key={c.id}><b>{c.by === 'moderator' ? `${MODERATOR_ICON} ${c.byName}` : c.by === USER ? 'You' : c.byName}</b> {c.text}{c.seenBy.length > 0 && <span className="muted"> · reached {c.seenBy.map((id) => agents.find((a) => a.id === id)?.name ?? id).join(', ')}</span>}</li>)}
            </ul>
          ) : <p className="muted">None yet.</p>}
          <TaskActions key={task.n} task={task} shown={shown} room={room} agents={agents} canStop={canOpen} onStop={onStop} />
        </section>
      </div>
    </aside>
  );
}

// The pane: the room's agents, its tasks by state, and the drawer of the one picked.
// `cards`: what each row's chat asks the user, by row: a task's show under it (and in its drawer), answered there.
// `view`: how the room is shown (its View menu): the columns, the cards, whether earlier tasks fold.
export function BoardPane({ room, board, rows, agents, cards, view = DEFAULT_VIEW, onAnswer, onClose, onOpenRow, onStopRow }: { room: Room; board?: Board; rows: Row[]; agents: AgentProfile[]; cards: Record<string, Confirmation[]>; view?: RoomViewPrefs; onAnswer: (row: string, answer: CardAnswer) => void; onClose: () => void; onOpenRow: (key: string) => void; onStopRow: (key: string) => void }) {
  const [picked, setPicked] = useState<number>();
  const [unfolded, setUnfolded] = useState(!view.fold);
  useEffect(() => setUnfolded(!view.fold), [view.fold]);
  const columns = COLUMNS.filter((c) => view.columns.includes(c.key));
  const all = board?.tasks ?? [];
  const folded = board ? all.filter((t) => isFolded(t, board)) : [];
  const tasks = unfolded ? all : all.filter((t) => !folded.includes(t));
  const task = all.find((t) => t.n === picked);
  const live = (t: RoomTask) => !!t.row && rows.some((r) => r.key === t.row && !r.stopped);
  const asksOf = (t: RoomTask): Confirmation[] => (t.row && live(t) && cards[t.row]) || [];
  const members = room.members.flatMap((id) => agents.filter((a) => a.id === id));
  const onIt = (a: AgentProfile) => tasks.filter((t) => t.agentId === a.id && (t.state === 'working' || t.state === 'pending')).sort((x, y) => (x.state === 'working' ? -1 : 0) - (y.state === 'working' ? -1 : 0))[0];
  const counts = columns.map((c) => `${tasks.filter((t) => c.states.includes(taskShown(t, rows))).length} ${c.title.toLowerCase()}`).join(' · ');
  return (
    <section className="room-board" aria-label="Board">
      <div className="room-board-bar">
        <b>Board</b>
        <span className="muted">{tasks.length ? counts : 'No tasks yet'}</span>
        {folded.length > 0 && (
          <button className="room-folded" onClick={() => setUnfolded(!unfolded)} aria-pressed={unfolded} title="The tasks of your earlier messages that ended">
            {unfolded ? 'Fold' : 'Show'} earlier messages’ tasks ({folded.length})
          </button>
        )}
        <button className="icon-button" onClick={onClose} title="Hide the board (B)" aria-label="Hide the board"><Icon name="close" size={15} /></button>
      </div>
      <div className="room-roster" aria-label="Agents">
        {members.map((a) => {
          const t = onIt(a);
          const shown = t ? taskShown(t, rows) : undefined;
          return (
            <span key={a.id} className={`room-seat${t ? '' : ' idle'}`} title={t ? `${a.name}: ${STATE_LABEL[shown!].toLowerCase()} · #${t.n} ${t.title}` : `${a.name}: free`}>
              <AgentFace agent={a} size={22} />
              <span className="room-seat-name">{a.name}</span>
              {t ? <><span className="muted">#{t.n}</span><span className={`room-dot is-${shown}`} aria-label={STATE_LABEL[shown!]} role="img" /></> : <span className="muted">free</span>}
              {t && live(t) && <button className="icon-button" onClick={() => onOpenRow(t.row!)} title={`Open ${a.name}'s session`} aria-label={`Open ${a.name}'s session`}><Icon name="goTo" size={13} /></button>}
            </span>
          );
        })}
      </div>
      <div className={`room-columns${view.compact ? ' compact' : ''}`}>
        {columns.map((c) => {
          const list = tasks.filter((t) => c.states.includes(taskShown(t, rows)));
          return (
            <div key={c.title} className="room-column" aria-label={c.title}>
              <div className="room-column-head">{c.title}<span className="room-column-count">{list.length}</span></div>
              {list.length ? list.map((t) => (
                <div key={t.n} className="room-task-wrap">
                  <TaskCard task={t} shown={taskShown(t, rows)} selected={t.n === picked} compact={view.compact} onPick={() => setPicked(t.n === picked ? undefined : t.n)} />
                  {/* What its agent asks you, answered here (in its drawer while that is open). */}
                  {t.n !== picked && asksOf(t).length > 0 && <AskingCards agent={t.agentName} confirmations={asksOf(t)} send={(a) => onAnswer(t.row!, a)} head={false} />}
                </div>
              )) : <p className="room-column-empty">None</p>}
            </div>
          );
        })}
      </div>
      {task && board && <TaskDrawer task={task} shown={taskShown(task, rows)} board={board} room={room} agents={agents} canOpen={live(task)} asks={asksOf(task)} onAnswer={(a) => onAnswer(task.row!, a)} onOpen={() => onOpenRow(task.row!)} onStop={() => live(task) && onStopRow(task.row!)} onClose={() => setPicked(undefined)} />}
    </section>
  );
}
