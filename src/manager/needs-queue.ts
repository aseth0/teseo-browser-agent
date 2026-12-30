// The queue of what needs you, on the Agents Panel's Home and a project's page: what waits for your answer
// first, then what failed or is blocked, each oldest first, one shown at a time.
// - One already in it keeps its place, and a new one goes after those of its kind: nothing moves under you.
// - The one shown stays until it goes by itself (answered here or elsewhere, closed). Then the next takes its
//   place, or the one before when it was the last.
// Pure: entrypoints/manager/NeedsYou shows it.

export interface Need {
  id: string;
  waits: boolean; // for your answer (else it failed, or is blocked)
  at: number; // since when: places it as it arrives, not later
}

export interface Queue {
  order: Need[];
  shown?: string; // the id of the one on screen (none: the queue is empty)
}

export const EMPTY_QUEUE: Queue = { order: [] };

const sameOrder = (a: readonly Need[], b: readonly Need[]) => a.length === b.length && a.every((n, i) => n.id === b[i]!.id && n.waits === b[i]!.waits);

// The queue with what needs you now. The very same one when nothing changed.
export function needsQueue(was: Queue, needs: readonly Need[]): Queue {
  const places = new Map(was.order.map((n, i) => [n.id, i]));
  const place = (n: Need) => places.get(n.id) ?? Infinity;
  const sorted = (list: readonly Need[]) =>
    [...list].sort((a, b) => Number(b.waits) - Number(a.waits) || (place(a) === place(b) ? a.at - b.at : place(a) - place(b)));
  const order = sorted(needs);
  const has = (id: string) => order.some((n) => n.id === id);
  const gone = was.order.find((n) => n.id === was.shown && !has(n.id));
  let shown = was.shown;
  if (gone) {
    // Where it would be now: the one after it comes, a new one too.
    const all = sorted([...needs, gone]);
    shown = (all[all.indexOf(gone) + 1] ?? order.at(-1))?.id;
  }
  shown ??= order[0]?.id;
  return shown === was.shown && sameOrder(order, was.order) ? was : { order, shown };
}

// The one before (-1) or after (1) shown; at an end, the same queue.
export function moved(queue: Queue, step: -1 | 1): Queue {
  const to = queue.order[queue.order.findIndex((n) => n.id === queue.shown) + step];
  return to ? { ...queue, shown: to.id } : queue;
}

// Where the one shown is: "at" of "of", from 1.
export const placeOf = (queue: Queue): { at: number; of: number } => ({ at: queue.order.findIndex((n) => n.id === queue.shown) + 1, of: queue.order.length });
