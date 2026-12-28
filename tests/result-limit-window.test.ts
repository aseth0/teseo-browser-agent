import { afterEach, describe, expect, it } from 'vitest';
import { limit, resultMax, resultMaxWithin, setLimitOverrides, toolResultFor, wrappedResultMax } from '../src/core/limits';
import { cutAndKeep, keptText } from '../src/core/kept-results';
import { stripMarks } from '../src/core/model-texts';
import { readMoreTool } from '../src/tools/read-more';
import { collect, loop, scripted, TOOL_SETTINGS } from './helpers';
import { runAgentLoop } from '../src/core/agent-loop';
import { ToolRegistry } from '../src/core/tool-registry';
import type { ChatEvent, Message } from '../src/core/types';

afterEach(() => setLimitOverrides(undefined));

describe('the tool result limit for a model\'s context window', () => {
  it('is a share of a known window, never less than the limit set nor more than it may be set to', () => {
    expect(toolResultFor(30_000)).toBe(12_000);
    expect(toolResultFor(128_000)).toBe(51_200);
    expect(toolResultFor(200_000)).toBe(80_000);
    expect(toolResultFor(8_000)).toBe(8_000); // 3,200 would be less than the limit
    expect(toolResultFor(1_000_000)).toBe(200_000);
  });

  it('is the limit set where the window is not known', () => {
    expect(toolResultFor(undefined)).toBe(8_000);
    setLimitOverrides({ toolResult: 20_000 });
    expect(toolResultFor(undefined)).toBe(20_000);
    expect(toolResultFor(30_000)).toBe(20_000); // the limit set is the least
  });

  it('follows the share set, and 0 keeps the limit set', () => {
    setLimitOverrides({ toolResultShare: 25 });
    expect(toolResultFor(100_000)).toBe(100_000);
    setLimitOverrides({ toolResultShare: 0 });
    expect(toolResultFor(200_000)).toBe(8_000);
  });

  it('is the run\'s where a tool runs, else the one set', () => {
    expect(resultMax({ resultMax: 50_000 })).toBe(50_000);
    expect(resultMax({})).toBe(limit('toolResult'));
    expect(resultMax()).toBe(8_000);
    expect(wrappedResultMax({ resultMax: 50_000 })).toBe(49_700);
    expect([resultMaxWithin(80_000, 300_000), resultMaxWithin(80_000, 40_000.7), resultMaxWithin(80_000, -5)]).toEqual([80_000, 40_000, 8_000]);
  });
});

describe('a long result in a run with a large window', () => {
  const long = 'x'.repeat(30_000);

  it('is not cut within the run\'s limit, and is cut at the limit set without one', () => {
    expect(cutAndKeep(long, 'toolResult', { conversationId: 'big', source: 'notes.read', max: toolResultFor(200_000) })).toBe(long);
    expect(stripMarks(cutAndKeep(long, 'toolResult', { conversationId: 'small', source: 'notes.read', max: undefined }))).toContain('cut at 8000 of 30000 characters');
  });

  it('is read on by tools.read_more in parts of the run\'s size', async () => {
    const cut = stripMarks(cutAndKeep(long, 'toolResult', { conversationId: 'parts', source: 'notes.read' }));
    const id = /id "([^"]+)"/.exec(cut)![1]!;
    expect(keptText('parts', id)?.next).toBe(8_000);
    const ctx = { settings: TOOL_SETTINGS, signal: new AbortController().signal, conversationId: 'parts' };
    // A run on a model with a large window: the rest at once.
    const rest = await readMoreTool().run({ id }, { ...ctx, resultMax: 80_000 });
    expect(rest.type === 'text' && stripMarks(rest.text)).not.toContain('reads on');
    expect(rest.type === 'text' && rest.text.match(/x/g)!.length).toBe(22_000);
    // One with none of its own: a part of the limit set, and a note to read on.
    const part = await readMoreTool().run({ id, from: 0 }, ctx);
    expect(part.type === 'text' && stripMarks(part.text)).toContain('of 30000 characters');
  });
});

// The room left in the window holds a run's results (core/agent-loop resultRoom): the window is 100,000
// tokens, a request is shortened past 90,000 of them, and the run's results may be 80,000 characters.
describe('a run\'s tool result limit, held to the room left in the window', () => {
  const user: Message[] = [{ role: 'user', parts: [{ type: 'text', text: 'read it' }] }];
  const call = (id: string, name: string): ChatEvent => ({ type: 'tool-call', id, name, args: { n: id } });
  // What each call was given, with tools that answer `size` characters; `input`: the request's tokens, as the server counts them.
  const limitsWith = async ({ input, calls, size = 10, effect = 'read', model = {}, own = true }: { input: number; calls: string[]; size?: number; effect?: 'read' | 'write'; model?: object; own?: boolean }) => {
    const given: (number | undefined)[] = [];
    const tools = new ToolRegistry();
    tools.register({ name: 'notes.read', description: 'read', inputSchema: {}, source: 'mcp', effect, run: async (_a, ctx) => (given.push(ctx.resultMax), { type: 'text', text: 'x'.repeat(size) }) });
    const provider = scripted([
      [...calls.map((id) => call(id, 'notes__read')), { type: 'usage', inputTokens: input, outputTokens: 0 }, { type: 'done', stopReason: 'tool_calls' }],
      [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }],
    ]);
    await collect(runAgentLoop(user, loop(provider, tools, { model: { contextWindow: 100_000, windowSource: 'server', ...model }, tools: { context: own ? { resultMax: 80_000 } : {} } }), new AbortController().signal));
    return given;
  };

  it('is the run\'s while it fits, what is left when it does not, and never less than the limit set', async () => {
    expect(await limitsWith({ input: 10_000, calls: ['a'] })).toEqual([80_000]); // 320,000 characters left
    expect(await limitsWith({ input: 80_000, calls: ['a'] })).toEqual([40_000]); // 10,000 tokens left
    expect(await limitsWith({ input: 89_900, calls: ['a'] })).toEqual([8_000]);
    expect(await limitsWith({ input: 95_000, calls: ['a'] })).toEqual([8_000]); // already past it
  });

  it('gives each result of a step what the ones before it left', async () => {
    // One after the other (actions): the second gets what the first did not take.
    expect(await limitsWith({ input: 80_000, calls: ['a', 'b'], size: 25_000, effect: 'write' })).toEqual([40_000, 15_000]);
    expect(await limitsWith({ input: 80_000, calls: ['a', 'b', 'c'], size: 25_000, effect: 'write' })).toEqual([40_000, 15_000, 8_000]);
  });

  it('shares it among the calls that run at once', async () => {
    expect(await limitsWith({ input: 80_000, calls: ['a', 'b'] })).toEqual([20_000, 20_000]);
  });

  it('leaves the limit as it is where the window is a guess, or the run has none of its own', async () => {
    expect(await limitsWith({ input: 89_900, calls: ['a'], model: { windowSource: 'default' } })).toEqual([80_000]);
    expect(await limitsWith({ input: 89_900, calls: ['a'], model: { contextWindow: undefined } })).toEqual([80_000]);
    expect(await limitsWith({ input: 89_900, calls: ['a'], own: false })).toEqual([undefined]);
  });
});
