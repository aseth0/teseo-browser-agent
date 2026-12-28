import { describe, expect, it } from 'vitest';
import { endLines, toolRoundsLine, usageNotice, usageNoticeOf, withUsageNotice } from '../src/context/usage-notice';
import { runAgentLoop } from '../src/core/agent-loop';
import { ToolRegistry } from '../src/core/tool-registry';
import type { ChatEvent, ChatRequest, LLMProvider, Message } from '../src/core/types';
import { collect, loop, scripted } from './helpers';

const always = usageNoticeOf(undefined);
const past = usageNoticeOf({ mode: 'threshold', threshold: 80 });

describe('usageNotice', () => {
  it('defaults to every request, from 70% on as a warning; the threshold within 30 to 99', () => {
    expect(always).toEqual({ mode: 'always', threshold: 70 });
    expect(usageNoticeOf({ threshold: 5 }).threshold).toBe(30);
    expect(usageNoticeOf({ threshold: 150 }).threshold).toBe(99);
    expect(usageNoticeOf({ threshold: Number.NaN }).threshold).toBe(70);
  });

  it('says the tokens used, the window and the share of it', () => {
    expect(usageNotice(always, 45_210, 128_000, 'server')).toBe('[Context used: 45,210 of 128,000 tokens (35%).]');
  });

  it('warns from the threshold on, naming chat.compact only when the model is offered it', () => {
    expect(usageNotice(always, 89_600, 128_000, 'server')).toContain('(70%). The window is filling up and the conversation will soon be compacted on its own; call chat__compact now');
    const without = usageNotice(always, 89_600, 128_000, 'server', false);
    expect(without).toContain('write down in your reply');
    expect(without).not.toContain('chat__compact');
  });

  it('past a threshold: nothing under it, the warning from it on', () => {
    expect(usageNotice(past, 100_000, 128_000, 'settings')).toBeUndefined(); // 78%
    expect(usageNotice(past, 102_400, 128_000, 'settings')).toContain('(80%). The window is filling up');
  });

  it('nothing when off, without a window, or on a window that is only a guess', () => {
    expect(usageNotice({ mode: 'off', threshold: 70 }, 100_000, 128_000, 'server')).toBeUndefined();
    expect(usageNotice(always, 100_000, undefined, 'server')).toBeUndefined();
    expect(usageNotice(always, 100_000, 72_000, 'default')).toBeUndefined();
  });
});

describe('withUsageNotice', () => {
  const ask: Message = { role: 'user', parts: [{ type: 'text', text: 'go' }] };
  const call: Message = { role: 'assistant', parts: [{ type: 'tool_call', id: 'c1', name: 'a', args: {} }, { type: 'tool_call', id: 'c2', name: 'b', args: {} }] };
  const results: Message = { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'c1', content: 'one' }, { type: 'tool_result', toolCallId: 'c2', content: 'two' }] };

  it('goes after the last tool result, leaving the messages given as they are', () => {
    const sent = withUsageNotice([ask, call, results], '[N]');
    expect(sent.at(-1)!.parts.map((p) => (p.type === 'tool_result' ? p.content : ''))).toEqual(['one', 'two\n\n[N]']);
    expect(sent.slice(0, 2)).toEqual([ask, call]);
    expect(results.parts[1]).toMatchObject({ content: 'two' });
  });

  it('goes as a part of your message when that is the last', () => {
    expect(withUsageNotice([ask], '[N]')[0]!.parts).toEqual([{ type: 'text', text: 'go' }, { type: 'text', text: '[N]' }]);
    expect(withUsageNotice([ask], undefined)).toEqual([ask]);
  });

  it('the agent loop sends it at the end of each request, sized as estimated, and keeps it out of the history', async () => {
    const tools = new ToolRegistry();
    tools.register({ name: 'browser.find', description: 'find', inputSchema: {}, source: 'browser', effect: 'read', run: async () => ({ type: 'text', text: 'found' }) });
    const provider = scripted([
      [{ type: 'tool-call', id: 'c1', name: 'browser__find', args: {} }, { type: 'done', stopReason: 'tool_calls' }],
      [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }],
    ]);
    const sizes: number[] = [];
    const atEnd = (messages: Message[], input: number) => {
      sizes.push(input);
      return withUsageNotice(messages, usageNotice(always, input, 1000, 'server'));
    };
    const events = await collect(runAgentLoop([ask], loop(provider, tools, { context: { atEnd } }), new AbortController().signal));
    expect(sizes).toHaveLength(2);
    expect(sizes[1]).toBeGreaterThan(sizes[0]!);
    const [first, second] = provider.requests;
    expect(first!.messages.at(-1)!.parts.at(-1)).toEqual({ type: 'text', text: `[Context used: ${sizes[0]} of 1,000 tokens (${Math.round(sizes[0]! / 10)}%).]` });
    expect(second!.messages[0]!.parts).toEqual(ask.parts); // the earlier request's line is gone
    expect(second!.messages.at(-1)!.parts.at(-1)).toMatchObject({ type: 'tool_result', content: expect.stringMatching(/^found\n\n\[Context used: /) });
    const kept = events.flatMap((e) => (e.type === 'message' ? [e.message] : []));
    expect(JSON.stringify(kept)).not.toContain('Context used');
  });
});

describe('tool rounds', () => {
  const ask: Message = { role: 'user', parts: [{ type: 'text', text: 'go' }] };
  const lastText = (req: ChatRequest) => {
    const p = req.messages.at(-1)!.parts.at(-1)!;
    return p.type === 'tool_result' ? p.content : p.type === 'text' ? p.text : '';
  };
  const finder = () => {
    const tools = new ToolRegistry();
    tools.register({ name: 'browser.find', description: 'find', inputSchema: {}, source: 'browser', effect: 'read', run: async () => ({ type: 'text', text: 'found' }) });
    return tools;
  };
  const callFind = (id: string): ChatEvent[] => [{ type: 'tool-call', id, name: 'browser__find', args: { id } }, { type: 'done', stopReason: 'tool_calls' }];
  // As the run's atEnd puts them (background/run-setup): the context-use line, if any, then the rounds.
  const atEndWith = (window?: number) => (messages: Message[], input: number, rounds: { used: number; max: number }) =>
    withUsageNotice(messages, endLines(usageNotice(always, input, window, 'server'), toolRoundsLine(rounds.used, rounds.max)));

  it('says the rounds used out of the limit', () => {
    expect(toolRoundsLine(0, 15)).toBe('[Tool rounds: 0/15.]');
    expect(toolRoundsLine(7, 30)).toBe('[Tool rounds: 7/30.]');
  });

  it('goes after the context-use line on a line of its own, or alone without it', () => {
    expect(endLines('[Context used: 1 of 2 tokens (50%).]', '[Tool rounds: 2/15.]')).toBe('[Context used: 1 of 2 tokens (50%).]\n[Tool rounds: 2/15.]');
    expect(endLines(undefined, '[Tool rounds: 2/15.]')).toBe('[Tool rounds: 2/15.]');
    expect(endLines(undefined, undefined)).toBeUndefined();
  });

  it('counts 0 on the first request and one more after each round, out of the run\'s limit, and is never kept', async () => {
    const provider = scripted([callFind('c1'), callFind('c2'), [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }]]);
    const events = await collect(runAgentLoop([ask], loop(provider, finder(), { context: { atEnd: atEndWith(undefined) } }), new AbortController().signal));
    expect(provider.requests.map(lastText)).toEqual(['[Tool rounds: 0/15.]', 'found\n\n[Tool rounds: 1/15.]', 'found\n\n[Tool rounds: 2/15.]']);
    expect(provider.requests[2]!.messages[0]!.parts).toEqual(ask.parts);
    const kept = events.flatMap((e) => (e.type === 'message' ? [e.message] : []));
    expect(JSON.stringify(kept)).not.toContain('Tool rounds');
  });

  it('goes with the context-use line first, and counts out of a limit the run was given', async () => {
    const provider = scripted([callFind('c1'), [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }]]);
    await collect(runAgentLoop([ask], loop(provider, finder(), { maxSteps: 40, context: { atEnd: atEndWith(100_000) } }), new AbortController().signal));
    const [first, second] = provider.requests.map(lastText);
    expect(first).toMatch(/^\[Context used: [\d,]+ of 100,000 tokens \(\d+%\)\.\]\n\[Tool rounds: 0\/40\.\]$/);
    expect(second).toMatch(/^found\n\n\[Context used: [\d,]+ of 100,000 tokens \(\d+%\)\.\]\n\[Tool rounds: 1\/40\.\]$/);
  });

  it('shows the same number on a request sent again within the same round', async () => {
    const requests: ChatRequest[] = [];
    const provider: LLMProvider = {
      listModels: async () => [],
      async *chat(req) {
        requests.push(structuredClone(req));
        if (requests.length === 1) yield* callFind('c1');
        else if (requests.length === 2) throw new Error('context too long');
        else yield* [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }] as ChatEvent[];
      },
    };
    const opts = loop(provider, finder(), { context: { atEnd: atEndWith(undefined) } });
    await collect(runAgentLoop([ask], { ...opts, model: { ...opts.model, overflowed: (e) => e.includes('too long') } }, new AbortController().signal));
    expect(requests.map(lastText)).toEqual(['[Tool rounds: 0/15.]', 'found\n\n[Tool rounds: 1/15.]', 'found\n\n[Tool rounds: 1/15.]']);
  });
});
