// What was answered on a task, oldest first. `first`: its agent's first answer on it, which the channel shows
// (its later ones are in the task's thread).
import type { RoomAnswer, RoomTask } from './board';

export function answersOf(t: RoomTask): (RoomAnswer & { first: boolean })[] {
  // A board of an earlier build says no time: when the task last changed.
  const at = t.answeredAt ?? (t.state === 'done' ? t.updatedAt : undefined);
  const all = [...(t.earlier ?? []), ...(t.answer && at !== undefined ? [{ by: t.agentId, byName: t.agentName, text: t.answer, at }] : [])];
  return all.map((a, i) => ({ ...a, first: all.findIndex((b) => b.by === a.by) === i }));
}
