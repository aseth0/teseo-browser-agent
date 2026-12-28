// The context-use line and a compaction during a turn (chat.compact, or on its own) with what the request
// view does around them: the session store (references, the turns a summary replaced, the index after
// it), the kept arguments of a failed call and the repeated-call guard.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
const { requestView } = await import('../src/context/request-view');
const { usageNotice, usageNoticeOf, withUsageNotice } = await import('../src/context/usage-notice');
const { ALL_PARTS, compactAsked } = await import('../src/context/compaction');
const { turnsBefore } = await import('../src/core/turns');
const { measureCall } = await import('../src/context/usage');
const { summarizedTurns } = await import('../src/session-store/turns');
const { sessionTools } = await import('../src/tools/session-tools');
const { clearKept } = await import('../src/core/kept-results');
const { text } = await import('../src/core/model-texts');
const { runAgentLoop } = await import('../src/core/agent-loop');
const { ToolRegistry } = await import('../src/core/tool-registry');
const { collect, loop, scripted } = await import('./helpers');

type Message = import('../src/core/types').Message;
type Settings = import('../src/storage/settings-types').Settings;
type ChatEvent = import('../src/core/types').ChatEvent;
type ToolContext = import('../src/core/types').ToolContext;
type Compaction = import('../src/core/types').Compaction;

afterEach(() => clearKept());

const ON = { providers: [], sessionStore: { enabled: true } } as unknown as Settings;
const OFF = { providers: [] } as unknown as Settings;

const BIG = Array.from({ length: 100 }, (_, i) => `row ${i + 1}: price ${(i + 1) * 3} euros`).join('\n');
const user = (t: string): Message => ({ role: 'user', parts: [{ type: 'text', text: t }] });
const reply = (t: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text: t }] });
const call = (id: string, name = 'web.read', args: unknown = { url: 'https://example.com/pricing' }): Message => ({ role: 'assistant', parts: [{ type: 'tool_call', id, name, args }] });
const result = (id: string, content: string, isError?: boolean): Message => ({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content, ...(isError && { isError }) }] });
const contentOf = (ms: Message[], at: number) => (ms[at]!.parts[0] as { content: string }).content;
const SUMMARY = 'Prices: row 1 is 3 euros, row 100 is 300 euros. Left: the yearly plan.';
const through = (turns: number): Compaction => ({ at: 1, turns, trimmed: ALL_PARTS, through: true, summary: SUMMARY, before: 0, after: 0 });

// A turn: a long read and a short one, then the conversation is compacted on the last results.
const turn: Message[] = [
  user('compare the prices'),
  call('c1'), result('c1', BIG),
  call('c2', 'web.read', { url: 'https://example.com/status' }), { ...result('c2', 'all fine'), compaction: through(1) },
];

describe('a compaction during a turn with the session store', () => {
  it('on: after the summary and the turns it hides, the references behind it and how to read the turns; then to go on', async () => {
    const out = requestView(ON, undefined, turn).messages;
    expect(out).toHaveLength(1);
    const [summary, index, go] = out[0]!.parts.map((p) => (p.type === 'text' ? p.text : ''));
    expect(summary).toContain(SUMMARY);
    expect(summary).toContain(text('compaction.hidden', { turns: '1' }));
    expect(index).toContain('- s1 · web__read(url="https://example.com/pricing")');
    expect(index).toContain(text('session.summary_turns', { turns: '1' }));
    expect(go).toBe(text('compaction.continue'));
    // The turn in progress is t1, read as any turn a summary replaced; its long result by its reference.
    const [t1] = summarizedTurns(turn, 400);
    expect(t1!.own).toContain('User: compare the prices');
    expect(t1!.own).toContain('kept as a reference');
    expect(t1!.own).toContain('all fine');
    const read = sessionTools().find((t) => t.name === 'session.read')!;
    const ctx: ToolContext = { signal: new AbortController().signal, settings: ON, conversationId: 'conv', messages: () => turn } as ToolContext;
    const back = await read.run({ id: 's1' }, ctx);
    expect(back.type === 'text' && back.text).toContain('row 100: price 300 euros');
  });

  it('off: the summary, the turns it hides and to go on, with no references', () => {
    const out = requestView(OFF, undefined, turn).messages;
    expect(out[0]!.parts.map((p) => (p.type === 'text' ? p.text.split('\n').at(-1) : ''))).toEqual([text('compaction.hidden', { turns: '1' }), text('compaction.continue')]);
  });

  it('what the run reads after it goes whole, then as the store and During a turn say', () => {
    const on = [...turn, call('c3'), result('c3', BIG)];
    for (const settings of [ON, OFF]) {
      const out = requestView(settings, undefined, on).messages;
      expect(out.map((m) => m.role)).toEqual(['user', 'assistant', 'tool']);
      expect(contentOf(out, 2)).toBe(BIG);
    }
  });
});

describe('the context-use line with the request view', () => {
  const stop: ChatEvent[] = [{ type: 'text-delta', text: 'Done' }, { type: 'done', stopReason: 'stop' }];
  const readCall = (id: string, args: unknown = { url: 'https://example.com/pricing' }): ChatEvent[] => [{ type: 'tool-call', id, name: 'web__read', args }, { type: 'done', stopReason: 'tool_calls' }];
  const registry = () => {
    const tools = new ToolRegistry();
    tools.register({ name: 'web.read', description: 'read', inputSchema: {}, source: 'browser', effect: 'read', run: async (a) => ({ type: 'text', text: (a as { url: string }).url.endsWith('pricing') ? BIG : 'ok' }) });
    tools.register({ name: 'chat.compact', description: 'compact', inputSchema: {}, source: 'user', effect: 'read', run: async () => ({ type: 'text', text: 'Compacting' }) });
    return tools;
  };
  // Runs the script with the request view of `settings`, recording what each request's line was sized on.
  const run = async (settings: Settings, history: Message[], steps: ChatEvent[][]) => {
    const provider = scripted(steps);
    const seen: { messages: Message[]; input: number }[] = [];
    const atEnd = (messages: Message[], input: number) => {
      seen.push({ messages, input });
      return withUsageNotice(messages, usageNotice(usageNoticeOf(undefined), input, 100_000, 'server'));
    };
    const view = (system: string | undefined, messages: Message[]) => requestView(settings, system, messages);
    // As the run compacts (background/run-compact): when the step called chat.compact, with a summary.
    const compact = async (messages: Message[]) => (compactAsked(messages) ? { compaction: { ...through(turnsBefore(messages, messages.length)), ranAfter: messages.length - 1 } } : {});
    const events = await collect(runAgentLoop(history, loop(provider, registry(), { context: { view, atEnd, compact } }), new AbortController().signal));
    return { provider, seen, events };
  };

  it('is sized on the request as sent, references and summary index included, and goes last', async () => {
    const summarized: Message = { ...user('and the yearly plan?'), compaction: { at: 0, turns: 1, trimmed: ALL_PARTS, summary: 'They compared prices.', before: 0, after: 0 } };
    const history = [user('compare the prices'), call('c1'), result('c1', BIG), reply('Row 1 is cheapest.'), summarized];
    const steps = [readCall('r1', { url: 'https://example.com/other' }), readCall('r2', { url: 'https://example.com/more' }), stop];
    const on = await run(ON, history, steps);
    const off = await run(OFF, history, steps);
    for (const { provider, seen } of [on, off]) {
      expect(seen).toHaveLength(3);
      seen.forEach(({ messages, input }, k) => {
        const req = provider.requests[k]!;
        expect(measureCall({ system: req.system, tools: req.tools ?? [], messages }, []).tokens.input).toBe(input);
        expect(req.messages).toEqual(withUsageNotice(messages, usageNotice(usageNoticeOf(undefined), input, 100_000, 'server')));
      });
    }
    // With the store the summary index is in what is sent, and counted.
    expect(JSON.stringify(on.provider.requests[0]!.messages)).toContain('Kept for this session');
    expect(JSON.stringify(off.provider.requests[0]!.messages)).not.toContain('Kept for this session');
    expect(on.seen[0]!.input).toBeGreaterThan(off.seen[0]!.input);
    expect(on.provider.requests[0]!.messages.at(-1)!.parts.at(-1)).toMatchObject({ type: 'text', text: expect.stringMatching(/^\[Context used: /) });
  });

  const compactCall: ChatEvent[] = [{ type: 'tool-call', id: 'k1', name: 'chat__compact', args: { instructions: 'keep the prices' } }, { type: 'done', stopReason: 'tool_calls' }];

  it('drops when the model compacts: the next request is the summary alone, the line after it', async () => {
    for (const settings of [ON, OFF]) {
      const { seen, provider, events } = await run(settings, [user('one'), reply('ok'), user('compare the prices')], [readCall('r1'), compactCall, stop]);
      expect(seen[2]!.input).toBeLessThan(seen[1]!.input / 2);
      const sent = provider.requests[2]!.messages;
      expect(sent).toHaveLength(1);
      const texts = sent[0]!.parts.map((p) => (p.type === 'text' ? p.text : ''));
      expect(texts[0]).toContain(text('compaction.hidden', { turns: '2' }));
      expect(texts.at(-2)).toBe(text('compaction.continue'));
      expect(texts.at(-1)).toMatch(/^\[Context used: /);
      // Kept on the step's results, which the chat gets with it.
      const stored = events.flatMap((e) => (e.type === 'message' && e.message.compaction ? [e.message] : []));
      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({ role: 'tool', compaction: { through: true, turns: 2, ranAfter: 6 } });
    }
  });

  it('never makes the guard take a read as left out, nor goes into the history', async () => {
    const steps = [readCall('r1', { url: 'https://example.com/status' }), readCall('r2', { url: 'https://example.com/status' }), readCall('r3', { url: 'https://example.com/status' }), stop];
    for (const settings of [ON, OFF]) {
      const { events } = await run(settings, [user('check the status')], steps);
      const results = events.flatMap((e) => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts : [])).map((p) => p.type === 'tool_result' && p.content);
      expect(results[1]).toMatch(/^ok\n\nThis exact call .* already returned this same result earlier in this turn/);
      expect(results[2]).toMatch(/^Not run: this exact call/);
      expect(JSON.stringify(events.flatMap((e) => (e.type === 'message' ? [e.message] : [])))).not.toContain('Context used');
    }
  });

  it('a read made again after the conversation was compacted is not a repeat', async () => {
    for (const settings of [ON, OFF]) {
      const { events } = await run(settings, [user('compare the prices')], [readCall('r1'), compactCall, readCall('r2'), stop]);
      const results = events.flatMap((e) => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts : [])).map((p) => p.type === 'tool_result' && p.content);
      expect(results[2]).toBe(BIG);
    }
  });
});
