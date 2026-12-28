import { describe, expect, it } from 'vitest';
import { planFlow } from '../src/entrypoints/sidepanel/plan-flow';

// The plan's steps as a small flow: three a row, the rows snaking, a line from each step to the next.
describe('the plan flow', () => {
  it('draws nothing with no steps, and one node with no line for one step', () => {
    expect(planFlow([])).toEqual({ width: expect.any(Number), height: 0, nodes: [], edges: [] });
    const one = planFlow(['pending']);
    expect(one.nodes).toHaveLength(1);
    expect(one.edges).toEqual([]);
  });

  it('puts three steps a row, the next row going back from right to left', () => {
    const { nodes } = planFlow(['done', 'done', 'in_progress', 'pending', 'pending']);
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    expect(ys[0]).toBe(ys[2]);
    expect(ys[3]).toBeGreaterThan(ys[2]!);
    expect(xs[0]! < xs[1]! && xs[1]! < xs[2]!).toBe(true);
    expect(xs[3]).toBe(xs[2]); // the row below starts under the end of the row above
    expect(xs[4]).toBe(xs[1]);
    expect(nodes.map((n) => n.status)).toEqual(['done', 'done', 'in_progress', 'pending', 'pending']);
  });

  it('draws a line from each step to the next, done once the step it leaves is', () => {
    const { edges } = planFlow(['done', 'done', 'in_progress', 'pending']);
    expect(edges.map((e) => e.done)).toEqual([true, true, false]);
    expect(edges[0]!.d).toMatch(/^M[\d.]+ [\d.]+H[\d.]+$/); // along a row: straight
    expect(edges[2]!.d).toMatch(/C/); // down to the next row: a bend
  });

  it('keeps every node and bend inside its box, however many steps', () => {
    for (const n of [1, 2, 3, 4, 6, 7, 12]) {
      const flow = planFlow(Array(n).fill('pending'));
      for (const node of flow.nodes) {
        expect(node.x).toBeGreaterThanOrEqual(0);
        expect(node.y).toBeGreaterThanOrEqual(0);
        expect(node.x + 14).toBeLessThanOrEqual(flow.width);
        expect(node.y + 14).toBeLessThanOrEqual(flow.height);
      }
      for (const e of flow.edges) for (const v of e.d.match(/-?[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 0)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(flow.width);
      }
    }
  });
});
