// A room's board: the tasks its moderator gave its agents, each with how it went. Kept per room in this
// browser (storage.local, `room-board:<id>`), changed by the moderator's tools (rooms/tools, in the
// background) and by the Agents Panel's page that runs the tasks (each an agent's row there), one change at
// a time across both (storage/serial). A task's number (#1, #2…) is how the moderator and the user name it.
// A round is what the moderator did for one message of the user's: a task is of the round it was given in.
import { browser } from 'wxt/browser';
import { escapeRegExp, isObject } from '../core/util';
import { serialized } from '../storage/serial';
import { watchKey } from '../storage/watch';
import { BRIEF_FIELDS, type Brief } from '../agents/brief';
import type { PanelMessage } from '../manager/protocol';

// pending: given, not started yet (its agent is on another task, or too many work); working: its agent is
// at it (waiting for you is its row's, not kept); done: it answered; failed: its turn ended in an error;
// stopped: its row was stopped (the page closed, or you stopped it); cancelled: the moderator took it back;
// declined: its agent said it is not its to do (room.decline); blocked: its agent cannot go on without the
// user or another (room.blocked). A declined or blocked task stays so until a comment wakes its agent.
export type TaskState = 'pending' | 'working' | 'done' | 'failed' | 'stopped' | 'cancelled' | 'declined' | 'blocked';
export const TASK_STATES: readonly TaskState[] = ['pending', 'working', 'done', 'failed', 'stopped', 'cancelled', 'declined', 'blocked'];

// Who may comment: the user, the moderator, or an agent of the room (by its id).
export const USER = 'user';
export const MODERATOR = 'moderator';

export interface RoomComment {
  id: string;
  by: string; // 'moderator', 'user', or an agent's id
  byName: string; // as it was named then
  text: string;
  at: number;
  mentions: string[]; // the agents it names (@name), by id; MODERATOR when it names the moderator
  seenBy: string[]; // the agents it reached (between two steps, or as a message that woke them)
}

// An answer given on a task before its last one, and by whom: the room's channel keeps showing it (rooms/channel).
export interface RoomAnswer {
  by: string; // the agent's id
  byName: string;
  text: string;
  at: number;
}

export interface RoomTask {
  n: number; // its number on the board, from 1
  round: number;
  agentId: string;
  agentName: string; // as it was named when given
  title: string; // its task, as given
  brief: Brief;
  url?: string; // the page its tab opens at (none: a new tab)
  after?: number[]; // the tasks it waits for (rooms/after): it starts once they have ended, with their answers
  state: TaskState;
  by?: string; // who asked for it: USER, an agent (it named this one in its answer), or MODERATOR (none: the moderator)
  byName?: string;
  begunAt?: number; // when its agent was given it: what was said in the channel until then it was told
  row?: string; // its agent's row in the Agents Panel, once it is at it: one per agent, for all its tasks
  conversationId?: string; // its run's conversation, once saved
  answer?: string; // its last reply, once done
  answeredAt?: number; // when it gave it (none: said as it declined or got blocked, or a board of an earlier build)
  earlier?: RoomAnswer[]; // what was answered before its last reply (taken up again, or given to another), oldest first
  reason?: string; // why it was declined, or is blocked
  proposal?: string; // what its agent proposes when it declines: another agent, or another task
  wake?: PanelMessage[]; // messages for its agent, which ended, to take it up again: handed by the page
  replies: number; // times a comment woke its agent once it had ended
  comments: RoomComment[];
  reassigned: number; // times the user gave it to another agent
  createdAt: number;
  updatedAt: number;
}

export interface RoomRound {
  n: number;
  userMessage: string; // what the user wrote, that the round's tasks are for
  at: number;
  direct?: boolean; // it named its agents: it went to them, not to the moderator (its conversation does not have it)
  wakes?: number; // times the moderator was woken in it (ROOM_WAKES at most)
}

// What happened to a task, for the channel to say; a decline also wakes the moderator, to find it another agent
// (manager/room-tasks).
// ('finished' and 'mentioned': of earlier builds.) handovers: an agent named another past the room's limit. unmet:
// nobody a task waited for answered, and it was not started.
export type RoomEventKind = 'finished' | 'declined' | 'blocked' | 'failed' | 'stopped' | 'hung' | 'mentioned' | 'handovers' | 'unmet';
const EVENT_KINDS: readonly RoomEventKind[] = ['finished', 'declined', 'blocked', 'failed', 'stopped', 'hung', 'mentioned', 'handovers', 'unmet'];
export interface RoomEvent {
  id: string;
  kind: RoomEventKind;
  n: number; // the task
  at: number;
  by?: string; // who: the agent's name (mentioned: who wrote)
  text?: string; // what goes with it: the comment (mentioned), the error (failed), the minutes (hung)
  told?: boolean; // the moderator was given it
}

export interface Board {
  rounds: RoomRound[];
  tasks: RoomTask[];
  events: RoomEvent[];
}

export const EMPTY_BOARD: Board = { rounds: [], tasks: [], events: [] };
export const ROOM_WAKES = 20; // times the moderator is woken in a round, at most, before the user writes again
const EVENTS_KEPT = 50; // those told, kept this many at most
export const boardKey = (roomId: string) => `room-board:${roomId}`;

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function briefOfStored(v: unknown): Brief | undefined {
  if (!isObject(v) || typeof v.task !== 'string' || !v.task.trim()) return undefined;
  const brief: Brief = { task: v.task };
  for (const k of BRIEF_FIELDS) if (typeof v[k] === 'string' && v[k]) brief[k] = v[k];
  return brief;
}

function commentOf(v: unknown): RoomComment | undefined {
  if (!isObject(v) || typeof v.text !== 'string' || typeof v.by !== 'string') return undefined;
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : []);
  return { id: str(v.id) ?? crypto.randomUUID(), by: v.by, byName: str(v.byName) ?? v.by, text: v.text, at: num(v.at), mentions: ids(v.mentions), seenBy: ids(v.seenBy) };
}

const answersOf = (v: unknown): RoomAnswer[] =>
  (Array.isArray(v) ? v : []).flatMap((a) => (isObject(a) && typeof a.by === 'string' && typeof a.text === 'string' ? [{ by: a.by, byName: str(a.byName) ?? a.by, text: a.text, at: num(a.at) }] : []));

function taskOf(v: unknown): RoomTask | undefined {
  if (!isObject(v) || typeof v.agentId !== 'string' || !Number.isInteger(v.n)) return undefined;
  const brief = briefOfStored(v.brief);
  if (!brief) return undefined;
  const state = TASK_STATES.find((s) => s === v.state) ?? 'stopped';
  const opt = <K extends string>(k: K, s: string | undefined) => (s ? { [k]: s } : {}) as Partial<Record<K, string>>;
  const earlier = answersOf(v.earlier);
  const after = (Array.isArray(v.after) ? v.after : []).filter((n): n is number => Number.isInteger(n));
  return {
    n: v.n as number, round: num(v.round, 1), agentId: v.agentId, agentName: str(v.agentName) ?? v.agentId, title: str(v.title) ?? brief.task, brief, state,
    ...opt('url', str(v.url)), ...(after.length && { after }), ...opt('by', str(v.by)), ...opt('byName', str(v.byName)), ...(typeof v.begunAt === 'number' && { begunAt: v.begunAt }), ...opt('reason', str(v.reason)), ...opt('proposal', str(v.proposal)), replies: num(v.replies),
    ...(Array.isArray(v.wake) && v.wake.length && { wake: v.wake.filter((m): m is PanelMessage => isObject(m) && typeof m.text === 'string' && typeof m.shown === 'string') }), ...opt('row', str(v.row)), ...opt('conversationId', str(v.conversationId)), ...(typeof v.answer === 'string' && { answer: v.answer }),
    ...(num(v.answeredAt) > 0 && { answeredAt: num(v.answeredAt) }), ...(earlier.length && { earlier }),
    comments: (Array.isArray(v.comments) ? v.comments : []).flatMap((c) => commentOf(c) ?? []), reassigned: num(v.reassigned), createdAt: num(v.createdAt), updatedAt: num(v.updatedAt),
  };
}

// A board as kept, from what storage has: what cannot be read is left out (another build's).
export function boardOf(v: unknown): Board {
  if (!isObject(v)) return EMPTY_BOARD;
  const rounds = (Array.isArray(v.rounds) ? v.rounds : []).flatMap((r) =>
    isObject(r) && Number.isInteger(r.n) && typeof r.userMessage === 'string' ? [{ n: r.n as number, userMessage: r.userMessage, at: num(r.at), ...(r.direct === true && { direct: true }), ...(num(r.wakes) > 0 && { wakes: num(r.wakes) }) }] : [],
  );
  const tasks = (Array.isArray(v.tasks) ? v.tasks : []).flatMap((t) => taskOf(t) ?? []);
  const events = (Array.isArray(v.events) ? v.events : []).flatMap((e): RoomEvent[] => {
    const kind = isObject(e) ? EVENT_KINDS.find((k) => k === e.kind) : undefined;
    if (!isObject(e) || !kind || !Number.isInteger(e.n)) return [];
    return [{ id: str(e.id) ?? crypto.randomUUID(), kind, n: e.n as number, at: num(e.at), ...(str(e.by) && { by: str(e.by) }), ...(str(e.text) !== undefined && { text: str(e.text) }), ...(e.told === true && { told: true }) }];
  });
  return { rounds, tasks, events };
}

export const loadBoard = async (roomId: string): Promise<Board> => boardOf((await browser.storage.local.get(boardKey(roomId)))[boardKey(roomId)]);

// A change of the board, read and written in one turn of its lock. `change` returns the board to keep (the
// same one: nothing written) and what to answer.
export async function changeBoard<T>(roomId: string, change: (b: Board) => { board: Board; result: T }): Promise<T> {
  return serialized(boardKey(roomId))(async () => {
    const before = await loadBoard(roomId);
    const { board, result } = change(before);
    if (board !== before) await browser.storage.local.set({ [boardKey(roomId)]: board });
    return result;
  });
}

// In its lock, as changeBoard: a change under way is not written back after it.
export const deleteBoard = (roomId: string): Promise<void> => serialized(boardKey(roomId))(() => browser.storage.local.remove(boardKey(roomId)));

export const onBoardChanged = (roomId: string, cb: () => void): (() => void) => watchKey('local', boardKey(roomId), () => cb());

// The user wrote to the moderator again: it may be woken ROOM_WAKES times more, whether or not its answer
// opens a round (room__assign does; one that only answers, comments or changes a task does not).
export function withUserWrote(b: Board): Board {
  const last = b.rounds.at(-1);
  if (!last?.wakes) return b;
  const { wakes: _wakes, ...kept } = last;
  return { ...b, rounds: b.rounds.map((r) => (r === last ? kept : r)) };
}

// The round of the user's message: the last one when it is for that message, else a new one.
export function roundFor(b: Board, userMessage: string, now = Date.now()): { board: Board; round: number } {
  const last = b.rounds.at(-1);
  if (last && !last.direct && last.userMessage === userMessage) return { board: b, round: last.n };
  const n = (last?.n ?? 0) + 1;
  return { board: { ...b, rounds: [...b.rounds, { n, userMessage, at: now }] }, round: n };
}

export const nextNumber = (b: Board) => b.tasks.reduce((m, t) => Math.max(m, t.n), 0) + 1;

// A task changed in place (none with that number: the board as it was).
export function withTask(b: Board, n: number, change: (t: RoomTask) => RoomTask): Board {
  if (!b.tasks.some((t) => t.n === n)) return b;
  return { ...b, tasks: b.tasks.map((t) => (t.n === n ? change(t) : t)) };
}

// Its answers so far once its last one is replaced (another reply) or taken off (given to another).
export const answersKept = (t: RoomTask): Pick<RoomTask, 'earlier'> =>
  t.answer && t.answeredAt ? { earlier: [...(t.earlier ?? []), { by: t.agentId, byName: t.agentName, text: t.answer, at: t.answeredAt }] } : t.earlier ? { earlier: t.earlier } : {};

// What its agent is at now: one task at a time in its one row; a task taken up again waits until it is handed its
// messages (`wake`).
export const isAtWork = (t: RoomTask) => t.state === 'working' && !!t.row && !t.wake?.length;

// The task an agent's run is on: the one at work, else the one that changed last (declined or blocked just now).
export const taskNow = (b: Board, agentId: string): RoomTask | undefined => {
  const own = b.tasks.filter((t) => t.agentId === agentId && !!t.row);
  return own.find(isAtWork) ?? own.sort((x, y) => y.updatedAt - x.updatedAt)[0];
};

// Still to be done by its agent: given and not started, or at it.
export const isOpen = (t: Pick<RoomTask, 'state'>) => t.state === 'pending' || t.state === 'working';

// A task's session deleted (from the Agents Panel's list): its task stays on the board, with no session (no
// row, no conversation, nothing left to hand it); one still open is stopped. The moderator's conversation
// names it, and it may be started again. `conversationId`: the session's, for one known by it alone.
export function withSessionDeleted(b: Board, task: number | undefined, conversationId: string | undefined, now = Date.now()): Board {
  const of = b.tasks.filter((t) => t.n === task || (!!conversationId && t.conversationId === conversationId));
  if (!of.length) return b;
  return {
    ...b,
    tasks: b.tasks.map((t) => {
      if (!of.includes(t)) return t;
      const { row: _row, conversationId: _conversation, wake: _wake, ...kept } = t;
      return { ...kept, ...((isOpen(t) || !!t.wake?.length) && { state: 'stopped' as const }), updatedAt: now };
    }),
  };
}

// "#3 Find venues": how a task is named to the model and to the user.
export const taskLabel = (t: Pick<RoomTask, 'n' | 'title'>) => `#${t.n} ${t.title}`;

// A task's number as the model writes it: 3, "3" or "#3".
export function taskNumber(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.trim().replace(/^#/, '')) : NaN;
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

// The agents a comment names: @ and an agent's name (any case), or @Moderator.
export function mentionsIn(said: string, agents: readonly { id: string; name: string }[]): string[] {
  // The longest names first, each taken out once found: "@Writer Pro" does not name Writer too.
  let left = said;
  const named = new Set<string>();
  for (const a of [...agents, { id: MODERATOR, name: 'Moderator' }].sort((x, y) => y.name.length - x.name.length)) {
    const at = new RegExp(`(^|[^\\w@])@${escapeRegExp(a.name)}(?![\\w])`, 'gi');
    if (!a.name || !at.test(left)) continue;
    named.add(a.id);
    left = left.replace(at, '$1 ');
  }
  return [...agents.map((a) => a.id), MODERATOR].filter((id) => named.has(id));
}

// The task an agent answers to now: its own at work, else its latest.
export const taskOfAgent = (b: Board, agentId: string): RoomTask | undefined =>
  b.tasks.filter((t) => t.agentId === agentId && t.state !== 'cancelled').sort((x, y) => Number(isOpen(y)) - Number(isOpen(x)) || y.n - x.n)[0];

// Ended, its agent free: a comment for it takes it up again (within the room's replies per task).
export const canWake = (t: Pick<RoomTask, 'state'>) => t.state === 'done' || t.state === 'declined' || t.state === 'blocked';

// The board with what happened: only a decline is for the moderator, the rest is told to no one but the channel. Of
// those told, the latest EVENTS_KEPT kept.
export function withEvent(b: Board, e: Omit<RoomEvent, 'id' | 'at'>, now = Date.now()): Board {
  const events = [...b.events, { id: crypto.randomUUID(), at: now, ...e, ...(e.kind !== 'declined' && { told: true }) }];
  const told = events.filter((x) => x.told).length;
  return { ...b, events: told > EVENTS_KEPT ? events.filter((x, i) => !x.told || events.slice(0, i + 1).filter((y) => y.told).length > told - EVENTS_KEPT) : events };
}

// Has nothing more to do: ended, declined, blocked, failed, stopped or taken back.
export const isSettled = (t: Pick<RoomTask, 'state' | 'wake'>) => !isOpen(t) && !t.wake?.length;

// The round the user's last message opened: what was done for it is the board's now; earlier ones fold.
export const currentRound = (b: Board) => b.rounds.at(-1)?.n ?? 0;

// The board once the user stopped task n from it (its row is stopped apart): stopped, and the channel says so.
export function withUserStopped(b: Board, n: number, now = Date.now()): Board {
  const t = b.tasks.find((x) => x.n === n);
  if (!t || !(isOpen(t) || t.state === 'blocked' || t.wake?.length)) return b;
  return withEvent(withTask(b, n, (x) => ({ ...x, state: 'stopped', wake: undefined, updatedAt: now })), { kind: 'stopped', n, by: t.agentName }, now);
}
