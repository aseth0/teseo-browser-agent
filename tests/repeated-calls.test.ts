import { describe, expect, it, vi } from 'vitest';
import { runAgentLoop, type LoopEvent } from '../src/core/agent-loop';
import { callKey, failuresInTurn, leftOutOf, repeatKind, sameResultsInTurn } from '../src/core/repeated-calls';
import { ToolRegistry } from '../src/core/tool-registry';
import { inRunOf, shortenRun } from '../src/context/in-run';
import type { ChatEvent, Message, Tool } from '../src/core/types';
import { collect, loop, scripted } from './helpers';

const user: Message[] = [{ role: 'user', parts: [{ type: 'text', text: 'click login' }] }];
const call = (id: string, args: unknown): ChatEvent[] => [{ type: 'tool-call', id, name: 'click', args }, { type: 'done', stopReason: 'tool_calls' }];
const resultsOf = (events: LoopEvent[]) => events.flatMap((e) => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts : []));

describe('callKey', () => {
  it('is the same whatever the order of the keys', () => {
    expect(callKey('click', { a: 1, b: { c: 2, d: [1] } })).toBe(callKey('click', { b: { d: [1], c: 2 }, a: 1 }));
    expect(callKey('click', { a: 1 })).not.toBe(callKey('click', { a: 2 }));
  });
});

describe('failuresInTurn', () => {
  it('counts the failed calls after your last message only', () => {
    const failing = (id: string): Message[] => [
      { role: 'assistant', parts: [{ type: 'tool_call', id, name: 'click', args: { ref: 'e1' } }] },
      { role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content: 'not found', isError: true }] },
    ];
    const history = [...user, ...failing('a'), ...user, ...failing('b'), ...failing('c')];
    expect(failuresInTurn(history).get(callKey('click', { ref: 'e1' }))).toBe(2);
  });
});

describe('runAgentLoop repeated failures', () => {
  it('says so on the second failure of the same call and does not run a third', async () => {
    const run = vi.fn(async () => ({ type: 'text' as const, text: 'Element not found', isError: true }));
    const log = vi.fn();
    const tools = new ToolRegistry();
    tools.register({ name: 'click', description: '', inputSchema: {}, source: 'browser', effect: 'read', run });
    const provider = scripted([call('c1', { ref: 'e1' }), call('c2', { ref: 'e1' }), call('c3', { ref: 'e1' }), call('c4', { ref: 'e2' }), [{ type: 'done', stopReason: 'stop' }]]);
    const results = resultsOf(await collect(runAgentLoop(user, loop(provider, tools, { hooks: { log } }), new AbortController().signal)));
    expect(results.map((r) => r.type === 'tool_result' && r.content)).toEqual([
      'Element not found',
      expect.stringMatching(/^Element not found\n\nThis exact call .* already failed earlier in this turn/),
      expect.stringMatching(/^Not run: this exact call .* already failed twice/),
      'Element not found', // other arguments: a call of its own
    ]);
    expect(run).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ tool: 'click', refused: 'repeated failing call' }));
  });

  it('lets the model call no tool once it sends again a call that was not run', async () => {
    const tools = new ToolRegistry();
    tools.register({ name: 'click', description: '', inputSchema: {}, source: 'browser', effect: 'read', run: async () => ({ type: 'text' as const, text: 'Element not found', isError: true }) });
    const provider = scripted([call('c1', {}), call('c2', {}), call('c3', {}), call('c4', {}), [{ type: 'text-delta', text: 'It cannot be clicked.' }, { type: 'done', stopReason: 'stop' }]]);
    await collect(runAgentLoop(user, loop(provider, tools), new AbortController().signal));
    expect(provider.requests.map((r) => [r.toolChoice, r.tools?.length])).toEqual([[undefined, 1], [undefined, 1], [undefined, 1], [undefined, 1], ['none', 1]]);
  });

  it('sends no tools after a request that let the model call none still got calls', async () => {
    const tools = new ToolRegistry();
    tools.register({ name: 'click', description: '', inputSchema: {}, source: 'browser', effect: 'read', run: async () => ({ type: 'text' as const, text: 'Element not found', isError: true }) });
    const provider = scripted([call('c1', {}), call('c2', {}), call('c3', {}), call('c4', {}), call('c5', {}), [{ type: 'done', stopReason: 'stop' }]]);
    await collect(runAgentLoop(user, loop(provider, tools), new AbortController().signal));
    expect(provider.requests.slice(4).map((r) => [r.toolChoice, r.tools?.length])).toEqual([['none', 1], [undefined, undefined]]);
  });

  it('does not count an action that worked', async () => {
    const run = vi.fn(async () => ({ type: 'text' as const, text: 'clicked' }));
    const tools = new ToolRegistry();
    tools.register({ name: 'click', description: '', inputSchema: {}, source: 'browser', effect: 'write', run });
    const provider = scripted([call('c1', {}), call('c2', {}), call('c3', {}), [{ type: 'done', stopReason: 'stop' }]]);
    const results = resultsOf(await collect(runAgentLoop(user, loop(provider, tools), new AbortController().signal)));
    expect(results.map((r) => r.type === 'tool_result' && r.content)).toEqual(['clicked', 'clicked', 'clicked']);
  });
});

describe('runAgentLoop invalid arguments', () => {
  it('says every problem with what to fix, without running or authorizing the call', async () => {
    const run = vi.fn(async () => ({ type: 'text' as const, text: 'scrolled' }));
    const authorize = vi.fn(async () => ({}));
    const tools = new ToolRegistry();
    const inputSchema = { type: 'object', properties: { direction: { type: 'string', enum: ['up', 'down'] }, amount: { type: 'number' } }, required: ['direction', 'ref'] };
    tools.register({ name: 'scroll', description: '', inputSchema, source: 'browser', effect: 'write', run });
    const provider = scripted([[{ type: 'tool-call', id: 'c', name: 'scroll', args: { direction: 'sideways', amount: '3' } }, { type: 'done', stopReason: 't' }], [{ type: 'done', stopReason: 'stop' }]]);
    const results = resultsOf(await collect(runAgentLoop(user, loop(provider, tools, { tools: { authorize } }), new AbortController().signal)));
    expect(results[0]).toMatchObject({
      isError: true,
      content: 'Invalid argument(s), so nothing was run:\n- ref: required, left out\n- direction: "sideways" is not one of up, down\nCall it again with them fixed.',
    });
    expect(run).not.toHaveBeenCalled();
    expect(authorize).not.toHaveBeenCalled();
  });

  it('runs a call whose arguments only needed reading', async () => {
    const run = vi.fn(async () => ({ type: 'text' as const, text: 'scrolled' }));
    const tools = new ToolRegistry();
    const inputSchema = { type: 'object', properties: { direction: { type: 'string', enum: ['up', 'down'] }, amount: { type: 'number' } } };
    tools.register({ name: 'scroll', description: '', inputSchema, source: 'browser', effect: 'read', run });
    const provider = scripted([[{ type: 'tool-call', id: 'c', name: 'scroll', args: { direction: 'Down', amount: '3' } }, { type: 'done', stopReason: 't' }], [{ type: 'done', stopReason: 'stop' }]]);
    await collect(runAgentLoop(user, loop(provider, tools), new AbortController().signal));
    expect(run).toHaveBeenCalledWith({ direction: 'down', amount: 3 }, expect.anything());
  });
});

describe('runAgentLoop same results again', () => {
  const read = (id: string, args: unknown = {}): ChatEvent[] => [{ type: 'tool-call', id, name: 'read', args }, { type: 'done', stopReason: 'tool_calls' }];
  const click = (id: string): ChatEvent[] => [{ type: 'tool-call', id, name: 'click', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
  const stop: ChatEvent[] = [{ type: 'done', stopReason: 'stop' }];
  const registry = (reads: () => string, extra: Partial<Tool> = {}) => {
    const tools = new ToolRegistry();
    tools.register({ name: 'read', description: '', inputSchema: {}, source: 'browser', effect: 'read', run: async () => ({ type: 'text' as const, text: reads() }), ...extra });
    tools.register({ name: 'click', description: '', inputSchema: {}, source: 'browser', effect: 'write', run: async () => ({ type: 'text' as const, text: 'clicked' }) });
    return tools;
  };
  const contents = (events: LoopEvent[]) => resultsOf(events).map((r) => r.type === 'tool_result' && r.content);

  it('says so on the second same result of the same read and does not run a third', async () => {
    const run = vi.fn(() => 'the page');
    const log = vi.fn();
    const provider = scripted([read('r1'), read('r2'), read('r3'), read('r4', { part: 2 }), stop]);
    const events = await collect(runAgentLoop(user, loop(provider, registry(run), { hooks: { log } }), new AbortController().signal));
    expect(contents(events)).toEqual([
      'the page',
      expect.stringMatching(/^the page\n\nThis exact call .* already returned this same result earlier in this turn/),
      expect.stringMatching(/^Not run: this exact call .* already returned the same result twice/),
      'the page', // other arguments: a call of its own
    ]);
    expect(run).toHaveBeenCalledTimes(3);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ tool: 'read', refused: 'repeated call, same result' }));
  });

  it('does not count a read whose result changed', async () => {
    let n = 0;
    const provider = scripted([read('r1'), read('r2'), read('r3'), read('r4'), stop]);
    const events = await collect(runAgentLoop(user, loop(provider, registry(() => `step ${++n}`)), new AbortController().signal));
    expect(contents(events)).toEqual(['step 1', 'step 2', 'step 3', 'step 4']);
  });

  it('starts again after an action that worked', async () => {
    const provider = scripted([read('r1'), read('r2'), click('c1'), read('r3'), read('r4'), stop]);
    const events = await collect(runAgentLoop(user, loop(provider, registry(() => 'the page')), new AbortController().signal));
    expect(contents(events)).toEqual(['the page', expect.stringMatching(/already returned this same result/), 'clicked', 'the page', expect.stringMatching(/already returned this same result/)]);
  });

  it('never counts a tool that waits by design', async () => {
    const wait = (id: string): ChatEvent[] => [{ type: 'tool-call', id, name: 'agent__wait', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    const provider = scripted([wait('w1'), wait('w2'), wait('w3'), stop]);
    const events = await collect(runAgentLoop(user, loop(provider, registry(() => 'working', { name: 'agent.wait' })), new AbortController().signal));
    expect(resultsOf(events).map((r) => r.type === 'tool_result' && r.content)).toEqual(['working', 'working', 'working']);
  });

  it('lets the model call no tool once it sends again a read that was not run', async () => {
    const provider = scripted([read('r1'), read('r2'), read('r3'), read('r4'), [{ type: 'text-delta', text: 'Done.' }, ...stop]]);
    await collect(runAgentLoop(user, loop(provider, registry(() => 'the page')), new AbortController().signal));
    expect(provider.requests.map((r) => r.toolChoice)).toEqual([undefined, undefined, undefined, undefined, 'none']);
  });

  it('counts what came earlier in the turn, without what was attached after a result', () => {
    const pair = (id: string, name: string, content: string, more: Partial<Extract<Message['parts'][number], { type: 'tool_result' }>> = {}): Message[] => [
      { role: 'assistant', parts: [{ type: 'tool_call', id, name, args: { a: 1 } }] },
      { role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content, ...more }] },
    ];
    const kind = (name: string) => (name === 'click' ? 'changes' : 'counted');
    const key = callKey('read', { a: 1 });
    const turn = [...user, ...pair('a', 'read', 'x'), ...pair('b', 'read', 'x\n\nA memory', { attached: [{ kind: 'memory', text: 'A memory' }] })];
    expect(sameResultsInTurn(turn, kind).get(key)?.times).toBe(2);
    expect(sameResultsInTurn([...turn, ...pair('c', 'click', 'clicked')], kind).size).toBe(0);
    expect(sameResultsInTurn([...turn, ...user], kind).size).toBe(0);
    const blocked = pair('c', 'read', 'Not run: this exact call (same tool, same arguments) already returned the same result twice in this turn, and no action ran since. Use what it returned, or change the arguments; to wait for the page to change, use a tool that waits. If it cannot be done, say so.\n\nA plan', { isError: true, attached: [{ kind: 'tool', text: 'A plan' }] });
    expect(sameResultsInTurn([...turn, ...blocked], kind).get(key)?.times).toBe(3);
    expect(failuresInTurn([...turn, ...blocked]).size).toBe(0);
  });

  it('does not count a read again whose result the model was sent shortened', async () => {
    const long = 'a long page '.repeat(400);
    const other = (id: string, q: number): ChatEvent[] => [{ type: 'tool-call', id, name: 'read', args: { q } }, { type: 'done', stopReason: 'tool_calls' }];
    // r1, then two other reads: r1 goes shortened (only the latest 2 whole), so the model calls it again.
    const provider = scripted([read('r1'), other('o1', 1), other('o2', 2), read('r2'), stop]);
    const view = (system: string | undefined, messages: Message[]) => ({ system, messages: shortenRun(messages, inRunOf(undefined)) });
    const events = await collect(runAgentLoop(user, loop(provider, registry(() => long), { context: { view } }), new AbortController().signal));
    expect(provider.requests[3]!.messages.some((m) => m.parts.some((p) => p.type === 'tool_result' && p.toolCallId === 'r1' && p.content !== long))).toBe(true);
    expect(contents(events).at(-1)).toBe(long);
  });

  it('knows the reads from the actions', () => {
    expect(repeatKind({ name: 'browser.read_page', effect: 'read' })).toBe('counted');
    expect(repeatKind({ name: 'browser.click', effect: 'write' })).toBe('changes');
    expect(repeatKind({ name: 'user.ask', effect: 'interact' })).toBe('changes');
    expect(repeatKind({ name: 'agent.wait', effect: 'read' })).toBe('free');
    expect(repeatKind(undefined)).toBe('changes');
  });

  it('finds the results not sent whole', () => {
    const r = (content: string): Message => ({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'a', content }] });
    expect([...leftOutOf([r('whole')], [r('[left out]')])]).toEqual(['a']);
    expect(leftOutOf([r('whole')], [r('whole')]).size).toBe(0);
  });
});
