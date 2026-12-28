// Comments on a room's board, and whom they reach. A comment reaches an agent it names (@name), and the
// agent of the task it is on when the user wrote it. An agent at work gets it between two
// of its steps (inboxOf, attached after a step's results); one whose task ended (done, declined, blocked)
// takes the task up again with it as its next message (`wake`, handed by the Agents Panel's page), at most
// the room's replies per task when an agent wrote it. What an agent wrote is its, not the user's.
import { markValue, stripMarks, text } from '../core/model-texts';
import type { PanelMessage } from '../manager/protocol';
import { MODERATOR, USER, canWake, changeBoard, isOpen, mentionsIn, taskLabel, taskNow, taskOfAgent, type Board, type RoomComment, type RoomTask } from './board';

// The text that reaches an agent: the user's word on its task, or another's comment (marked as theirs).
export function commentText(c: Pick<RoomComment, 'by' | 'byName' | 'text'>, on: Pick<RoomTask, 'n' | 'title'>): string {
  if (c.by === USER) return text('room.comment_user', { text: c.text });
  return text('room.comment_agent', { from: c.byName, task: taskLabel(on), text: c.by === MODERATOR ? c.text : markValue(stripMarks(c.text), 'tool') });
}
const wakeOf = (c: RoomComment, on: RoomTask): PanelMessage => ({ text: commentText(c, on), shown: `${c.byName} on ${taskLabel(on)}: ${c.text}` });

export interface Commented {
  board: Board;
  comment: RoomComment;
  woken: RoomTask[]; // tasks taken up again by it
  capped: RoomTask[]; // tasks whose agent it did not wake: they had the room's replies
}

// A comment on task n (none with that number: undefined). `agents`: the room's, for its @names; `replies`:
// the room's limit of agent replies per task.
export function withComment(b: Board, n: number, by: { id: string; name: string }, said: string, agents: readonly { id: string; name: string }[], replies: number, now = Date.now()): Commented | undefined {
  const on = b.tasks.find((t) => t.n === n);
  if (!on) return undefined;
  const mentions = mentionsIn(said, agents).filter((id) => id !== by.id);
  const comment: RoomComment = { id: crypto.randomUUID(), by: by.id, byName: by.name, text: said, at: now, mentions, seenBy: [] };
  const fromAgent = by.id !== USER && by.id !== MODERATOR;
  const targets = [...new Set([...mentions.filter((id) => id !== MODERATOR), ...(!fromAgent ? [on.agentId] : [])])].filter((id) => id !== by.id);
  const woken: RoomTask[] = [];
  const capped: RoomTask[] = [];
  let tasks = b.tasks;
  for (const id of targets) {
    const t = id === on.agentId && !fromAgent ? on : taskOfAgent({ ...b, tasks }, id);
    if (!t || !canWake(t)) continue; // at work it gets it between two steps; one that failed or stopped, not
    if (fromAgent && t.replies >= replies) {
      capped.push(t);
      continue;
    }
    const next: RoomTask = { ...t, state: 'working', replies: t.replies + (fromAgent ? 1 : 0), wake: [...(t.wake ?? []), wakeOf(comment, on)], updatedAt: now };
    comment.seenBy.push(id);
    woken.push(next);
    tasks = tasks.map((x) => (x.n === t.n ? next : x));
  }
  tasks = tasks.map((x) => (x.n === n ? { ...x, comments: [...x.comments, comment], updatedAt: now } : x));
  return { board: { ...b, tasks }, comment, woken, capped };
}

// What reaches an agent at work on task `own` between two of its steps: the comments for it it has not
// had, each marked as had.
export function inboxOf(b: Board, agentId: string, own: number): { board: Board; texts: string[] } {
  const texts: string[] = [];
  const tasks = b.tasks.map((t) => {
    let changed = false;
    const comments = t.comments.map((c) => {
      const forIt = c.mentions.includes(agentId) || (t.n === own && (c.by === USER || c.by === MODERATOR));
      if (!forIt || c.by === agentId || c.seenBy.includes(agentId)) return c;
      texts.push(commentText(c, t));
      changed = true;
      return { ...c, seenBy: [...c.seenBy, agentId] };
    });
    return changed ? { ...t, comments } : t;
  });
  return texts.length ? { board: { ...b, tasks }, texts } : { board: b, texts };
}

// An agent's own task, while it is at it: what room.decline and room.blocked change.
export const ownOpen = (b: Board, n: number | undefined, agentId: string) => b.tasks.find((t) => t.n === n && t.agentId === agentId && (isOpen(t) || t.state === 'blocked'));

// Where the comments that reach an agent between two steps come from, as its chat names them (context/pieces).
export const ROOM_BOARD_SOURCE = 'room-board';

// The comments for that agent it has not had, marked as had: what goes after its step's results.
export const takeInbox = (roomId: string, agentId: string): Promise<string[]> =>
  changeBoard(roomId, (b) => {
    const own = taskNow(b, agentId);
    if (!own) return { board: b, result: [] };
    const { board, texts } = inboxOf(b, agentId, own.n);
    return { board, result: texts };
  });
