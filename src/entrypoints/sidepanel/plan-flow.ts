// The plan's steps as a small flow diagram (the faint watermark behind the plan's list): one node a step,
// three a row, the rows snaking (left to right, then right to left), a line from each step to the next.
// Pure: drawn from the statuses alone, so the panel builds it again only when they change.
import type { PlanStep } from '../../tools/user/shapes';

type Status = PlanStep['status'];

export const FLOW_PER_ROW = 3;
export const FLOW_NODE = 14; // a node's side
const NODE = FLOW_NODE;
const GAP_X = 20; // between two nodes of a row
const GAP_Y = 12; // between two rows
const TURN = 9; // how far a line bends out past a row's end when it goes down to the next row
const PAD = 2 + TURN; // around the nodes: room for the bends, and for a stroke not to be cut

export interface PlanFlow {
  width: number;
  height: number;
  nodes: { x: number; y: number; status: Status }[]; // each node's top left corner
  edges: { d: string; done: boolean }[]; // a step to the next; done once the step it leaves is
}

export function planFlow(statuses: readonly Status[]): PlanFlow {
  const rows = Math.ceil(statuses.length / FLOW_PER_ROW);
  const cols = Math.min(statuses.length, FLOW_PER_ROW);
  const width = PAD * 2 + cols * NODE + (cols - 1) * GAP_X;
  const height = rows ? 4 + rows * NODE + (rows - 1) * GAP_Y : 0;
  const nodes = statuses.map((status, i) => {
    const row = Math.floor(i / FLOW_PER_ROW);
    const at = i % FLOW_PER_ROW;
    const col = row % 2 ? FLOW_PER_ROW - 1 - at : at;
    return { x: PAD + col * (NODE + GAP_X), y: 2 + row * (NODE + GAP_Y), status };
  });
  const edges = nodes.slice(1).map((to, k) => {
    const from = nodes[k]!;
    const half = NODE / 2;
    if (from.y === to.y) {
      const right = to.x > from.x;
      const x1 = right ? from.x + NODE : from.x;
      const x2 = right ? to.x : to.x + NODE;
      return { d: `M${x1} ${from.y + half}H${x2}`, done: from.status === 'done' };
    }
    // Down to the next row: out past the end of the row and back, on the side the row ended.
    const onRight = Math.floor(k / FLOW_PER_ROW) % 2 === 0; // an even row ends on the right
    const x = onRight ? from.x + NODE : from.x;
    const out = onRight ? x + TURN : x - TURN;
    return { d: `M${x} ${from.y + half}C${out} ${from.y + half} ${out} ${to.y + half} ${x} ${to.y + half}`, done: from.status === 'done' };
  });
  return { width, height, nodes, edges };
}
