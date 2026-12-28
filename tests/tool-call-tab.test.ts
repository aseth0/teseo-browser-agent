import { describe, expect, it } from 'vitest';
import { runToolCall } from '../src/core/tool-call';
import type { Tool, ToolContext } from '../src/core/types';

// A call judged by where it goes (tabOnceAllowed) asks for its context again once allowed: the run's tab is
// opened then, not to ask.
const tool = (more: Partial<Tool> = {}): Tool => ({ name: 'browser.navigate', description: '', inputSchema: { type: 'object' }, source: 'browser', effect: 'write', run: async (_a, ctx) => ({ type: 'text', text: String(ctx.tabId) }), ...more });
const steps = (asked: (boolean | undefined)[], refused?: string) => ({
  context: async (_t: Tool, allowed?: boolean): Promise<ToolContext> => (asked.push(allowed), { tabId: allowed ? 7 : undefined } as ToolContext),
  authorize: async () => (refused ? { refused } : {}),
  answer: async (end: { kind: string; result?: { type: string; text?: string } }) => (end.kind === 'ran' ? end.result?.text : end.kind),
  outcome: () => ({ size: 0 }),
});

describe("a call's tab", () => {
  it('is asked for again once a tabOnceAllowed call is allowed, and not when it is refused', async () => {
    const asked: (boolean | undefined)[] = [];
    expect(await runToolCall(tool({ tabOnceAllowed: true }), {}, {} as ToolContext, steps(asked) as never)).toBe('7');
    expect(asked).toEqual([undefined, true]);
    const denied: (boolean | undefined)[] = [];
    expect(await runToolCall(tool({ tabOnceAllowed: true }), {}, {} as ToolContext, steps(denied, 'no') as never)).toBe('refused');
    expect(denied).toEqual([undefined]);
  });

  it('is asked for once for any other tool', async () => {
    const asked: (boolean | undefined)[] = [];
    await runToolCall(tool(), {}, {} as ToolContext, steps(asked) as never);
    expect(asked).toEqual([undefined]);
  });
});
