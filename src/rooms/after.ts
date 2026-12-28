// A task that goes after others (room.assign's `after`): it waits until they have ended, then starts with what they
// answered, to go on from it or to check it.
import { answersOf } from './answers';
import { MODERATOR, isSettled, withEvent, type Board, type RoomTask } from './board';

export const goesAfter = (b: Board, t: RoomTask): RoomTask[] => (t.after ?? []).flatMap((n) => b.tasks.filter((x) => x.n === n));

// Whether it still waits: for one at work or blocked, or for the one to replace who declined (`replacing`: the
// moderator may still pick it).
export const stillWaits = (b: Board, t: RoomTask, replacing: (declined: RoomTask) => boolean): boolean =>
  goesAfter(b, t).some((x) => !isSettled(x) || x.state === 'blocked' || (x.state === 'declined' && replacing(x)));

// None of those it waited for answered: there is nothing for it to start with.
export const nothingToGoOn = (b: Board, t: RoomTask): boolean => {
  const before = goesAfter(b, t);
  return before.length > 0 && before.every((x) => !answersOf(x).length);
};

export function withUnmet(b: Board, ns: readonly number[], now = Date.now()): Board {
  const of = b.tasks.filter((t) => ns.includes(t.n) && t.state === 'pending');
  if (!of.length) return b;
  const tasks = b.tasks.map((t) => (of.includes(t) ? { ...t, state: 'stopped' as const, updatedAt: now } : t));
  return of.reduce<Board>((x, t) => withEvent(x, { kind: 'unmet', n: t.n, by: t.agentName }, now), { ...b, tasks });
}

// The moderator, told that one declined, gave task n in its place: those that wait for it wait for n instead.
export function withReplacement(b: Board, n: number): Board {
  const by = b.tasks.find((t) => t.n === n);
  const waiting = b.tasks.filter((t) => t.state === 'pending' && t.after?.length && t.n !== n);
  const declined = b.tasks.find((t) => t.state === 'declined' && t.round === by?.round && waiting.some((w) => w.after!.includes(t.n)));
  if (!by || by.after?.length || (by.by ?? MODERATOR) !== MODERATOR || !declined) return b;
  return { ...b, tasks: b.tasks.map((t) => (waiting.includes(t) && t.after!.includes(declined.n) ? { ...t, after: t.after!.map((x) => (x === declined.n ? n : x)) } : t)) };
}

// Those it went after, as it is told: who did not answer says how it ended.
export const afterNames = (b: Board, t: RoomTask): string =>
  goesAfter(b, t).map((x) => (answersOf(x).length ? x.agentName : `${x.agentName} (${x.state})`)).join(', ');
