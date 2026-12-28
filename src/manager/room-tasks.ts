// What the Agents Panel's page does for a room's board (rooms/board): each agent of the room works in one row of its
// own under the moderator's, for all it is asked there, one task at a time (made with its first, gone on with
// after), and the board is told how each task goes: working (waiting for you too), done with its answer, failed, or
// stopped. A task waits while its agent is on another, and while as many agents work as Settings → Limits lets the
// panel run (panelAgents).
import { text } from '../core/model-texts';
import { nothingToGoOn, stillWaits } from '../rooms/after';
import { agentWrote } from '../rooms/board-view';
import { ROOM_WAKES, answersKept, isAtWork, isOpen, taskLabel, withEvent, type Board, type RoomEvent, type RoomTask, type TaskState } from '../rooms/board';
import type { PanelMessage } from './protocol';
import { isBusy, panelRowOf, type Row } from './rows';

export interface RoomSync {
  begin: RoomTask[]; // to give their agent now, in order: asked and not started, or taken up again by a comment
  stop: string[]; // rows to stop: no task of the board is theirs
  update: { n: number; row: string; state: TaskState; answer?: string; conversationId?: string }[]; // what its row says now of the task it is on
  unmet: number[]; // tasks that waited for others, none of which answered: not to be started
  gone: number[]; // tasks at work whose row is no longer in the page
}

// What the page is giving an agent now (useRoomTasks), the board or the rows not saying so yet: the task, its agent
// and the row it goes to. Nothing is read from that row, nor given to that agent, until then.
export interface Beginning {
  n: number;
  agentId: string;
  row?: string;
}

// What a task is once its row says how it goes: one declined, blocked or cancelled stays so (its agent's
// turn ends after it said so; a comment that wakes it makes it working again).
export const nextState = (was: TaskState, row: TaskState): TaskState => (was === 'declined' || was === 'blocked' || was === 'cancelled' ? was : row);

const stateOf = (row: Row): { state: TaskState; answer?: string; conversationId?: string } => {
  const r = panelRowOf(row);
  const conversationId = r.conversation;
  const state: TaskState = r.state === 'done' ? 'done' : r.state === 'failed' ? 'failed' : r.state === 'stopped' ? 'stopped' : 'working';
  return { state, ...(r.state === 'done' && r.answer !== undefined && { answer: r.answer }), ...(conversationId && { conversationId }) };
};

// At work, or waiting for the user: its agent is taken.
export const taskRowBusy = (row: Row) => row.task !== undefined && !row.stopped && !row.removing && stateOf(row).state === 'working';

// The room whose conversation that status says is now its moderator's, and that conversation: only from
// the moderator's own row (a room's, with no task: a task's agent saves a conversation of its own), once it
// is said and saved, and when the room does not have it yet.
export function roomConversationOf(row: Pick<Row, 'roomId' | 'task'> | undefined, status: { said: boolean; saved?: boolean; conversationId: string }, rooms: readonly { id: string; conversationId?: string }[]): { roomId: string; conversationId: string } | undefined {
  if (!row?.roomId || row.task !== undefined || !status.said || !status.saved) return undefined;
  const room = rooms.find((r) => r.id === row.roomId);
  return room && room.conversationId !== status.conversationId ? { roomId: room.id, conversationId: status.conversationId } : undefined;
}

// A room starting over (a new conversation): the tasks that still work, wait to start or wait for the user,
// which must be stopped first; and the rows of its tasks, taken out of the page (their conversations stay
// in the history).
export function roomStartOver(board: Board | undefined, rows: Row[], roomId: string): { open: number; rows: string[] } {
  const own = rows.filter((r) => r.roomId === roomId && r.task !== undefined);
  const open = new Set([...(board?.tasks ?? []).filter((t) => isOpen(t) || !!t.wake?.length).map((t) => t.n), ...own.filter(taskRowBusy).map((r) => r.task!)]);
  return { open: open.size, rows: own.map((r) => r.key) };
}

// The row an agent of the room works in, if it has one in the page (stopped or not).
export const seatOf = (rows: Row[], roomId: string, agentId: string): Row | undefined =>
  rows.find((r) => r.roomId === roomId && r.task !== undefined && r.agentId === agentId && !r.removing);

const latest = (tasks: RoomTask[]) => [...tasks].sort((a, b) => b.updatedAt - a.updatedAt)[0];

// What to do for that room's board, the page's rows as they are. `max`: the agents of rooms that may work at once.
export function roomSync(board: Board, rows: Row[], roomId: string, max: number, beginning: readonly Beginning[] = []): RoomSync {
  const out: RoomSync = { begin: [], stop: [], update: [], unmet: [], gone: [] };
  const moderator = rows.find((r) => r.roomId === roomId && r.task === undefined);
  const waits = (t: RoomTask) => !!t.after?.length && t.state === 'pending' && stillWaits(board, t, (x) => mayReplace(board, moderator, x.n));
  const held = (t: RoomTask) => beginning.some((x) => x.n === t.n);
  for (const row of rows) {
    if (row.roomId !== roomId || row.task === undefined || row.removing || beginning.some((x) => x.row === row.key || x.agentId === row.agentId)) continue;
    const mine = board.tasks.filter((t) => t.row === row.key && t.state !== 'cancelled');
    if (!mine.length) {
      if (!row.stopped) out.stop.push(row.key);
      continue;
    }
    // With no task at work, a row that works was written to in its own chat: it goes on with its last one.
    const t = mine.find(isAtWork) ?? (taskRowBusy(row) && !mine.some((x) => x.wake?.length) ? latest(mine) : undefined);
    if (!t) continue;
    const now = stateOf(row);
    if (nextState(t.state, now.state) !== t.state || (now.answer !== undefined && now.answer !== t.answer) || (now.conversationId && now.conversationId !== t.conversationId)) out.update.push({ n: t.n, row: row.key, ...now });
  }
  for (const t of board.tasks) if (isAtWork(t) && !held(t) && !rows.some((r) => r.key === t.row)) out.gone.push(t.n);
  const busy = rows.filter(taskRowBusy);
  const taken = new Set([...busy.flatMap((r) => (r.roomId === roomId ? [r.agentId] : [])), ...beginning.map((x) => x.agentId), ...board.tasks.filter(isAtWork).map((t) => t.agentId)]);
  let working = busy.length + beginning.filter((x) => !busy.some((r) => r.key === x.row)).length;
  // The first asked first; one taken up again, by when it was.
  const since = (t: RoomTask) => (t.state === 'pending' ? t.createdAt : t.updatedAt);
  const waiting = board.tasks.filter((t) => t.state === 'pending' || (t.state === 'working' && !!t.wake?.length)).sort((a, b) => since(a) - since(b) || a.n - b.n);
  for (const t of waiting) {
    if (held(t) || waits(t)) continue;
    if (t.state === 'pending' && nothingToGoOn(board, t)) {
      out.unmet.push(t.n);
      continue;
    }
    if (taken.has(t.agentId) || working >= max) continue;
    out.begin.push(t);
    taken.add(t.agentId);
    working++;
  }
  return out;
}

// The board with what the rows said: each change only while the task is still that row's.
export function withRowStates(board: Board, sync: Pick<RoomSync, 'update' | 'gone'>, now = Date.now()): Board {
  if (!sync.update.length && !sync.gone.length) return board;
  const ended: { n: number; state: TaskState; by: string }[] = [];
  const tasks = board.tasks.map((t) => {
    // Not one a comment woke since that was read (its row says it ended until it is told): it is not done
    // again.
    const u = t.wake?.length ? undefined : sync.update.find((x) => x.n === t.n && x.row === t.row);
    const state = u && nextState(t.state, u.state);
    if (u && state !== t.state && state === 'failed') ended.push({ n: t.n, state, by: t.agentName });
    // Another answer: the one before is kept with its time. What it says as it declines or gets blocked is no answer.
    if (u) return { ...t, state: state!, ...(u.answer !== undefined && u.answer !== t.answer && { ...answersKept(t), answer: u.answer, answeredAt: state === 'done' ? now : undefined }), ...(u.conversationId && { conversationId: u.conversationId }), updatedAt: now };
    if (sync.gone.includes(t.n) && isAtWork(t)) return { ...t, state: 'stopped' as const, updatedAt: now };
    return t;
  });
  // The channel says which failed.
  return ended.reduce<Board>((b, e) => withEvent(b, { kind: 'failed', n: e.n, by: e.by }, now), { ...board, tasks });
}

// The board once a task goes to its agent's row: at work there, its messages taken (those given, not any added
// since). None: it was stopped, or given to another, meanwhile.
export function withBegun(board: Board, n: number, agentId: string, row: string, given: number, now = Date.now()): Board | undefined {
  const t = board.tasks.find((x) => x.n === n);
  if (!t || t.agentId !== agentId || !(t.state === 'pending' || (t.state === 'working' && t.wake?.length))) return undefined;
  const { wake, ...rest } = t;
  const left = wake?.slice(given) ?? [];
  return { ...board, tasks: board.tasks.map((x) => (x.n === n ? { ...rest, ...(left.length && { wake: left }), row, state: 'working' as const, begunAt: t.begunAt ?? now, updatedAt: now } : x)) };
}

// The conversation an agent of the room goes on with when it has no row: its last one there that may be opened.
export const conversationOfAgent = (board: Board, agentId: string, mayOpen: (id: string) => boolean): string | undefined =>
  [...board.tasks].sort((a, b) => b.updatedAt - a.updatedAt).find((t) => t.agentId === agentId && t.conversationId && mayOpen(t.conversationId))?.conversationId;

// A decline as the moderator reads it (TEXT_DEFS room.event_declined): who, which task, why, and what it proposes.
export function eventText(e: RoomEvent, board: Board): string {
  const t = board.tasks.find((x) => x.n === e.n);
  return text('room.event_declined', { agent: e.by ?? t?.agentName ?? '', task: t ? taskLabel(t) : `#${e.n}`, reason: agentWrote(e.text ?? ''), proposal: t?.proposal ? agentWrote(t.proposal) : text('room.proposal_none') });
}

// The moderator, ready to be woken: its chat there, no turn running, nothing given it still to send.
export const moderatorIdle = (row: Row | undefined) =>
  !!row && !row.stopped && !row.removing && row.status?.state === 'idle' && !row.pending?.length && (row.status.given ?? 0) >= (row.handed ?? 0);

// Whether the moderator may still give another agent what the one of task n declined: it has not been told yet, or it
// is at it.
function mayReplace(board: Board, moderator: Row | undefined, n: number): boolean {
  if (!moderator || moderator.stopped || moderator.removing || panelRowOf(moderator).state === 'failed') return false;
  const untold = board.events.some((e) => e.kind === 'declined' && e.n === n && !e.told) && (board.rounds.at(-1)?.wakes ?? 0) < ROOM_WAKES;
  return untold || isBusy(moderator) || !moderatorIdle(moderator);
}

// What wakes the moderator now (none: nothing, or it may not be woken now): the declines it was not told, one line
// each, to find another agent. At most ROOM_WAKES times in a round. `given`: the events given it already, the board
// not told yet.
export function dueWake(board: Board, moderator: Row | undefined, given: ReadonlySet<string> = new Set()): { message: PanelMessage; ids: string[] } | undefined {
  if (!moderatorIdle(moderator) || (board.rounds.at(-1)?.wakes ?? 0) >= ROOM_WAKES) return undefined;
  const untold = board.events.filter((e) => e.kind === 'declined' && !e.told && !given.has(e.id));
  if (!untold.length) return undefined;
  const lines = untold.map((e) => eventText(e, board)).join('\n');
  return { message: { text: lines, shown: lines, notice: true }, ids: untold.map((e) => e.id) };
}

// The board once the moderator was woken with those: told, counted in the round.
export function withWoken(board: Board, ids: string[]): Board {
  const last = board.rounds.at(-1);
  return {
    ...board,
    events: board.events.map((e) => (ids.includes(e.id) ? { ...e, told: true } : e)),
    rounds: board.rounds.map((r) => (r === last ? { ...r, wakes: (r.wakes ?? 0) + 1 } : r)),
  };
}

// The task rows at work that took no step for that long: told once per stall. `seen`: each row's last step
// as the page saw it, and whether that stall was told.
export interface Activity {
  sig: string;
  at: number;
  told?: boolean;
}
export function hungRows(rows: Row[], seen: Map<string, Activity>, now: number, ms: number): Row[] {
  const hung: Row[] = [];
  for (const row of rows) {
    if (row.task === undefined || row.stopped || row.status?.state !== 'working') {
      seen.delete(row.key);
      continue;
    }
    const s = row.status;
    const sig = `${s.step}|${s.lastTool ?? ''}|${s.given}|${s.turnStartedAt ?? ''}`;
    const was = seen.get(row.key);
    if (!was || was.sig !== sig) {
      seen.set(row.key, { sig, at: now });
      continue;
    }
    if (!was.told && now - was.at >= ms) {
      was.told = true;
      hung.push(row);
    }
  }
  return hung;
}
