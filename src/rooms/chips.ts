// The chips under a message of the user's in a room's channel: one per agent of the room it concerned, with whether it
// wanted to answer and, once asked, how it goes. Those that go after others come after them (rooms/after).
import type { Votes } from '../core/types';
import { goesAfter } from './after';
import { isAtWork, isOpen, type Board, type RoomTask, type TaskState } from './board';

// yes, no: what it said; spare: it said yes and was not picked. Else its task's state.
export interface Chip {
  name: string;
  state: 'yes' | 'no' | 'spare' | TaskState;
  tasks: RoomTask[]; // its tasks for that message, oldest first
  now?: RoomTask; // the one that says how it goes
  after: string[]; // whom it waits for, still to start
  then: boolean; // the first of those that go after the ones before
}

// `deciding`: the moderator may still pick who said yes.
export function chipsOf(board: Board, tasks: readonly RoomTask[], votes: Votes | undefined, deciding: boolean): Chip[] {
  const depth = (t: RoomTask, seen: readonly number[] = []): number =>
    seen.includes(t.n) ? 0 : Math.max(0, ...goesAfter(board, t).map((x) => 1 + depth(x, [...seen, t.n])));
  const byAgent = new Map<string, RoomTask[]>();
  for (const t of [...tasks].sort((a, b) => a.n - b.n)) byAgent.set(t.agentId, [...(byAgent.get(t.agentId) ?? []), t]);
  const asked = [...byAgent.values()].map((own) => ({ own, depth: depth(own[0]!) })).sort((a, b) => a.depth - b.depth);
  const chips = asked.map(({ own, depth: d }, i): Chip => {
    const now = own.find(isAtWork) ?? own.find(isOpen) ?? own.at(-1)!;
    return { name: now.agentName, state: now.state, tasks: own, now, after: now.state === 'pending' ? goesAfter(board, now).map((x) => x.agentName) : [], then: i > 0 && d > asked[i - 1]!.depth };
  });
  const rest = (names: readonly string[], state: Chip['state']) => names.filter((n) => !chips.some((c) => c.name === n)).map((name): Chip => ({ name, state, tasks: [], after: [], then: false }));
  return [...chips, ...rest(votes?.yes ?? [], deciding ? 'yes' : 'spare'), ...rest(votes?.no ?? [], 'no')];
}
