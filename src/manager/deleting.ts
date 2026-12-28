// Deleting a session from the Agents Panel: its saved conversation goes from the history, as Settings →
// History deletes one (history/store deleteConversations). One open here is closed first, as its ✕ does: a
// working one is stopped, and its conversation is deleted only once its row has gone (its chat saves its
// turn as it stops, and would save it again). One open in another chat now is not deleted from here. Pure.
import type { Board } from '../rooms/board';
import type { Room } from '../rooms/store';
import type { Row } from './rows';
import type { Session } from './sessions';

// Whether it can be deleted here, and why not (then no trash is shown for it).
export function canDelete(s: Session): { ok: true } | { ok: false; why: string } {
  if (!s.conversationId || !s.conversation) return { ok: false, why: 'Not saved yet: close it instead' };
  if (s.held && s.held !== 'manager') return { ok: false, why: 'Open in another chat now: close it there to delete it' };
  return { ok: true };
}

// What deleting it does to its room, if it is one's: its moderator's conversation now (the room starts over,
// as its New conversation does: its board emptied, its tasks' sessions deleted with it), or a task's session
// on its board (that task stopped, if it works, and left on the board with no session). Another session of a
// room (an earlier conversation) is deleted as any. `boards`: those read (the rooms open in the page); a
// closed room's tasks are known by their rows (and by the board read as it is deleted).
export type RoomPart = { room: Room; moderator: true } | { room: Room; task: number };
export function roomPartOf(s: Session, rooms: readonly Room[], boards: Readonly<Record<string, Board>>): RoomPart | undefined {
  const roomId = s.row?.roomId ?? s.conversation?.projectId;
  const room = roomId ? rooms.find((r) => r.id === roomId) : undefined;
  if (!room) return undefined;
  const task = s.row?.task ?? (s.conversationId ? boards[room.id]?.tasks.find((t) => t.conversationId === s.conversationId)?.n : undefined);
  if (task !== undefined) return { room, task };
  if ((s.row && s.row.roomId) || (s.conversationId && room.conversationId === s.conversationId)) return { room, moderator: true };
  return undefined;
}

// What its confirmation asks.
export function deleteQuestion(s: Session, part?: RoomPart): string {
  if (part && 'moderator' in part) return 'Delete this conversation? The room starts over: its board is emptied, its agents at work are stopped, and its tasks\' sessions are deleted too.';
  if (part) return `${s.state === 'working' || s.state === 'waiting' ? 'Stop this agent and delete its session?' : 'Delete this session?'} What it answered stays in the room; asked again, it starts anew.`;
  const busy = s.state === 'working' || s.state === 'waiting';
  if (busy) return 'Stop this agent and delete its session?';
  return s.pinned ? 'Delete this pinned session?' : 'Delete this session?';
}

// The conversation a row shows now (once its chat said something), else the one it went on with.
export const conversationOfRow = (r: Row): string | undefined => (r.status?.said ? r.status.conversationId : r.conversationId);

// Rows closed to delete their conversation (row key → conversation id), checked against the rows now:
// those gone are due to delete; those still there keep the conversation their chat shows now.
export function settleDeletes(pending: ReadonlyMap<string, string>, rows: readonly Row[]): { due: string[]; pending: Map<string, string> } {
  const due: string[] = [];
  const still = new Map<string, string>();
  for (const [key, id] of pending) {
    const row = rows.find((r) => r.key === key);
    if (row) still.set(key, conversationOfRow(row) ?? id);
    else due.push(id);
  }
  return { due, pending: still };
}
