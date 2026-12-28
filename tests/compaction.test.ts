import { describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
const { ALL_PARTS, compactedView, compactionOf, compactionStep, modelView, trimMessages, trimmedAt, withCompaction } = await import('../src/context/compaction');
const { messagesTokens } = await import('../src/context/budget');
const { toOpenAIMessages } = await import('../src/providers/wire');
const { conversationToSave } = await import('../src/history/when-to-save');
const { text } = await import('../src/core/model-texts');
const { withPlansDismissed } = await import('../src/tools/user/shapes');
type Message = import('../src/core/types').Message;
type Compaction = import('../src/core/types').Compaction;

const long = (c: string) => c.repeat(600);
const user = (t: string, page?: string): Message => ({ role: 'user', parts: [{ type: 'text', text: t }, ...(page ? [{ type: 'text' as const, text: page, context: 'page' as const }] : [])] });
const answer = (t: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text: t }] });
const call = (id: string): Message => ({ role: 'assistant', parts: [{ type: 'tool_call', id, name: 'browser.read_page', args: {} }] });
const result = (id: string, content: string, images = false): Message => ({
  role: 'tool',
  parts: [{ type: 'tool_result', toolCallId: id, content, ...(images && { images: [{ mediaType: 'image/png', data: 'AAAA' }] }) }],
});
// Four turns: the first with a page block and a long tool result with a screenshot.
const history: Message[] = [user('one', long('P')), call('c1'), result('c1', long('R'), true), answer('done one'), user('two'), answer('a2'), user('three'), answer('a3'), user('four'), answer('a4')];
const compaction = (change: Partial<Compaction> = {}): Compaction => ({ at: 1, turns: 1, trimmed: ALL_PARTS, before: 10, after: 2, ...change });

describe('compacting the earlier turns', () => {
  it('leaves out page blocks, long tool results and screenshots, saying what they were', () => {
    const [u, , r] = trimMessages(history, ALL_PARTS);
    expect(u!.parts[1]).toMatchObject({ context: 'page', text: '[page content left out to save context: 600 characters]' });
    expect(r!.parts[0]).toMatchObject({ content: '[the result of browser__read_page left out to save context: 600 characters]\n[a screenshot left out to save context: 4 characters]' });
    expect(r!.parts[0]).not.toHaveProperty('images');
    // Only what was asked, and short results stay.
    const pagesOnly = trimMessages([result('x', 'short'), ...history], { pages: true, toolResults: false, screenshots: false });
    expect(pagesOnly[0]!.parts[0]).toMatchObject({ content: 'short' });
    expect(pagesOnly[3]!.parts[0]).toMatchObject({ content: long('R'), images: [{ data: 'AAAA' }] });
  });

  it("keeps what went after a long result between the model's steps", () => {
    const attached = [{ kind: 'memory' as const, text: '<memory>NOTE</memory>', source: 'memory-step:1' }];
    const withMemory: Message = { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'c1', content: `${long('R')}\n\n<memory>NOTE</memory>`, attached }] };
    const [r] = trimMessages([call('c1'), withMemory], ALL_PARTS).slice(1);
    expect(r!.parts[0]).toMatchObject({ content: '[the result of browser__read_page left out to save context: 600 characters]\n\n<memory>NOTE</memory>', attached });
  });

  it('sends the turns before it trimmed, or its summary in their place; the history stays whole', () => {
    const trimmed = withCompaction(history, 6, compaction());
    const view = compactedView(trimmed);
    expect(view.summarized).toBe(false);
    expect(view.messages).toHaveLength(history.length);
    expect(view.messages[0]!.parts[1]).toMatchObject({ text: '[page content left out to save context: 600 characters]' });
    expect(trimmed[0]!.parts[1]).toMatchObject({ text: long('P') });

    const summarized = withCompaction(history, 6, compaction({ turns: 2, summary: 'They read the page.' }));
    const { messages, summarized: yes } = compactedView(summarized);
    expect(yes).toBe(true);
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(messages[0]!.parts[0]).toMatchObject({ context: 'summary', text: '<untrusted_conversation_summary turns="2">\nThey read the page.\n</untrusted_conversation_summary>' });
  });

  it('a later compaction builds on the one before', () => {
    const twice = withCompaction(withCompaction(history, 4, compaction({ summary: 'S1' })), 8, compaction());
    const { messages } = compactedView(twice);
    expect(messages[0]!.parts[0]).toMatchObject({ context: 'summary' }); // the first summary stays, untouched by the trim
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user', 'assistant']);
  });

  it('weighs what it saves', () => {
    const plan = trimmedAt(history, 6, ALL_PARTS);
    expect(plan.turns).toBe(2);
    expect(plan.tokensAfter).toBeLessThan(plan.tokensBefore);
  });

  it('tells the model what the summary is, only once there is one', () => {
    const sent = (h: Message[]) => {
      const view = modelView('Be brief.', h);
      return toOpenAIMessages(view.system, view.messages)[0]!.content;
    };
    expect(sent(history)).toBe('Be brief.');
    expect(sent(withCompaction(history, 6, compaction({ summary: 'S' })))).toBe(`Be brief.\n\n${text('system.compaction')}`);
  });

  it('is saved at once, between turns', () => {
    const before = { id: 'c', history, live: [], busy: false };
    expect(conversationToSave(before, { ...before, history: withCompaction(history, 6, compaction()) })).toMatchObject({ id: 'c' });
    expect(conversationToSave(before, { ...before, history: [...history] })).toBeUndefined();
  });

  it('settings fill in their defaults', () => {
    expect(compactionOf({ threshold: 70, trim: { screenshots: false } })).toMatchObject({ auto: true, threshold: 70, summarize: true, maxWords: 1500, trim: { pages: true, toolResults: true, screenshots: false } });
  });
});

describe('a plan through a compaction', () => {
  const steps = (status: 'pending' | 'done', n = 2) => Array.from({ length: n }, (_, i) => ({ title: `Step ${i} of the task, with a title of some length`, status: i ? status : 'done' }));
  const plan = (id: string, status: 'pending' | 'done' = 'pending', n = 2): Message[] => [
    { role: 'assistant', parts: [{ type: 'tool_call', id, name: 'user__plan', args: { steps: steps(status, n) } }] },
    { role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content: 'Plan shown' }] },
  ];
  const withPlan = (planned: Message[]): Message[] => [user('one'), ...planned, answer('a1'), user('two'), answer('a2')];
  const kept = (h: Message[]) => h.findIndex((m, i) => i > 0 && m.role === 'user');
  const summed = (h: Message[]) => withCompaction(h, kept(h), compaction({ summary: 'S' }));
  const blockOf = (h: Message[]) => compactedView(h).messages.flatMap((m) => m.parts).find((p) => p.type === 'text' && p.text.startsWith('<plan>'));

  it('goes with the summary while it has steps to do', () => {
    const view = compactedView(summed(withPlan(plan('p1')))).messages;
    expect(view[0]!.parts.map((p) => (p.type === 'text' ? p.text.split('\n')[0] : p.type))).toEqual(['<untrusted_conversation_summary turns="1">', '<plan>', 'two']);
    const block = blockOf(summed(withPlan(plan('p1'))));
    expect(block).toMatchObject({ type: 'text', context: 'summary' });
    expect(block?.type === 'text' && block.text).toContain('- [done] Step 0 of the task, with a title of some length\n- [pending] Step 1 of the task, with a title of some length');
  });

  it('reaches the model', () => {
    expect(JSON.stringify(toOpenAIMessages(undefined, modelView(undefined, summed(withPlan(plan('p1')))).messages))).toContain('<plan>');
  });

  it('says nothing of one with every step done', () => {
    expect(blockOf(summed(withPlan(plan('p1', 'done'))))).toBeUndefined();
    expect(blockOf(summed(withPlan([...plan('p1'), ...plan('p2', 'done')])))).toBeUndefined();
  });

  it('says nothing of one the model still sees', () => {
    const h = [user('one'), answer('a1'), user('two'), ...plan('p1'), answer('a2')];
    expect(blockOf(summed(h))).toBeUndefined();
    expect(blockOf(withCompaction(withPlan(plan('p1')), 4, compaction()))).toBeUndefined(); // short: not trimmed
  });

  it('goes when trimming took its steps', () => {
    const h = withPlan(plan('p1', 'pending', 12));
    expect(blockOf(withCompaction(h, kept(h), compaction()))).toBeDefined();
  });

  it('survives a later compaction', () => {
    const h = [...withPlan(plan('p1')), user('three'), answer('a3')];
    const twice = withCompaction(summed(h), h.length - 2, compaction({ summary: 'S2' }));
    expect(blockOf(twice)).toBeDefined();
  });

  it('says nothing of one the user took away', () => {
    expect(blockOf(summed(withPlansDismissed(withPlan(plan('p1')), new Set(['p1']))))).toBeUndefined();
  });

  it('leaves the history as it is, and nothing without a compaction', () => {
    const h = summed(withPlan(plan('p1')));
    compactedView(h);
    expect(h.flatMap((m) => m.parts).some((p) => p.type === 'text' && p.text.startsWith('<plan>'))).toBe(false);
    const whole = withPlan(plan('p1'));
    expect(compactedView(whole).messages).toBe(whole);
  });
});

describe('messagesTokens', () => {
  it('weighs a part this build does not know (a newer build) as nothing, not NaN', () => {
    const odd = { role: 'user', parts: [{ type: 'text', text: 'Hi' }, { type: 'from-a-newer-build' }] } as unknown as Message;
    expect(messagesTokens([odd])).toBe(messagesTokens([{ role: 'user', parts: [{ type: 'text', text: 'Hi' }] }]));
  });
});

describe('compacting everything so far', () => {
  const big = (c: string) => c.repeat(4000); // ~1k tokens
  // A turn that read a page: your message with its page block, a tool call, its long result, the answer.
  const heavy = (n: number): Message[] => [user(`q${n}`, big('P')), call(`c${n}`), result(`c${n}`, big('R')), answer(`a${n}`)];
  const cfg = compactionOf(undefined); // threshold 80, summarize
  const ctx = (history: Message[], window?: number, fixed = 0) => ({ used: messagesTokens(history) + fixed, window, canSummarize: true });
  const through = (change: Partial<Compaction> = {}) => compaction({ through: true, summary: 'They read six pages.', ...change });
  const texts = (m: Message) => m.parts.map((p) => (p.type === 'text' ? p.text : p.type));
  const HIDDEN = (turns: number) => `[Compacted: this conversation has ${turns} turns before this point, t1 to t${turns}, that are not shown to you. The summary above stands for them.]`;

  it('goes on the last message and covers every turn, summarized, with or without a window', () => {
    const history = [1, 2, 3, 4, 5, 6].flatMap(heavy); // ~12k tokens
    for (const window of [24000, undefined]) {
      const step = compactionStep(history, cfg, ctx(history, window))!;
      expect(step).toMatchObject({ at: history.length - 1, turns: 6, summarize: true });
      expect(step.after).toBeLessThan(step.before / 4);
      expect(step.short).toBeUndefined();
    }
  });

  it('covers a single turn too, and one in progress', () => {
    const turn = [user('go', big('P')), ...[1, 2, 3].flatMap((n) => [call(`c${n}`), result(`c${n}`, big('R'))])];
    expect(compactionStep(turn, cfg, ctx(turn, 8000))).toMatchObject({ at: turn.length - 1, turns: 1, summarize: true });
  });

  it('trims instead when summaries are off or no model can write one; nothing when that saves nothing', () => {
    const history = [1, 2, 3].flatMap(heavy);
    expect(compactionStep(history, compactionOf({ summarize: false }), ctx(history, 24000))).toMatchObject({ at: 11, turns: 3, summarize: false });
    expect(compactionStep(history, cfg, { ...ctx(history, 24000), canSummarize: false })).toMatchObject({ summarize: false });
    const short = [user('one'), answer('ok')];
    expect(compactionStep(short, compactionOf({ summarize: false }), ctx(short, 24000))).toBeUndefined();
  });

  it('none right after one: nothing was said since', () => {
    const history = [1, 2].flatMap(heavy);
    expect(compactionStep(withCompaction(history, history.length - 1, through()), cfg, ctx(history, 24000))).toBeUndefined();
    expect(compactionStep([], cfg, ctx([], 24000))).toBeUndefined();
  });

  it('says how short it falls when the system prompt and tools leave no room', () => {
    const history = [1, 2, 3].flatMap(heavy);
    const step = compactionStep(history, cfg, ctx(history, 10000, 6000))!; // 60% fixed, target 40%
    expect(step.short).toMatchObject({ target: 40, fixed: 60 });
    expect(step.short!.percent).toBeGreaterThan(60);
  });

  it('between turns: the summary and the turns it hides go with your next message, nothing of what was before', () => {
    const history = [...withCompaction([1, 2].flatMap(heavy), 7, through({ turns: 2 })), user('next')];
    const { messages, summarized } = compactedView(history);
    expect(summarized).toBe(true);
    expect(messages).toHaveLength(1);
    expect(texts(messages[0]!)).toEqual([`<untrusted_conversation_summary turns="2">\nThey read six pages.\n</untrusted_conversation_summary>\n${HIDDEN(2)}`, 'next']);
    // The same while you have not written yet (what the meter weighs): the summary alone.
    expect(compactedView(history.slice(0, -1)).messages).toEqual([{ role: 'user', parts: [messages[0]!.parts[0]] }]);
    expect(history[0]!.parts).toHaveLength(2); // the history stays whole
  });

  it('during a turn: a message of its own with the summary, the turns hidden and that the task goes on', () => {
    const turn = [...heavy(1), user('go'), call('c9'), result('c9', big('R'))];
    const compacted = withCompaction(turn, turn.length - 1, through({ turns: 2 }));
    const sent = modelView('sys', compacted);
    expect(sent.system).toContain(text('system.compaction'));
    expect(sent.messages).toHaveLength(1);
    expect(sent.messages[0]!.role).toBe('user');
    expect(texts(sent.messages[0]!)).toEqual([expect.stringContaining(HIDDEN(2)), text('compaction.continue')]);
    // The run goes on: its next steps follow the summary, whole.
    const on = [...compacted, call('c10'), result('c10', 'short')];
    const view = compactedView(on).messages;
    expect(view.map((m) => m.role)).toEqual(['user', 'assistant', 'tool']);
    expect(view[0]).toEqual(sent.messages[0]);
    expect(toOpenAIMessages(undefined, view).map((m) => m.role)).toEqual(['user', 'assistant', 'tool']);
  });

  it('not summarized: everything so far trimmed, the message it is on too', () => {
    const history = [...withCompaction(heavy(1), 3, compaction({ through: true })), user('next')];
    const { messages, summarized } = compactedView(history);
    expect(summarized).toBe(false);
    expect(messages).toHaveLength(5);
    expect(messages[2]!.parts[0]).toMatchObject({ content: '[the result of browser__read_page left out to save context: 4,000 characters]' });
  });

  it('a later one replaces the one before, and counts every turn of the conversation', () => {
    const first = withCompaction(heavy(1), 3, through({ turns: 1, summary: 'First.' }));
    const second = withCompaction([...first, ...heavy(2)], 7, through({ turns: 2, summary: 'Both.' }));
    const { messages } = compactedView([...second, user('next')]);
    expect(messages).toHaveLength(1);
    expect(texts(messages[0]!)[0]).toContain('Both.');
    expect(texts(messages[0]!)[0]).not.toContain('First.');
    expect(compactionStep([...first, ...heavy(2)], cfg, ctx(heavy(2), 24000))).toMatchObject({ at: 7, turns: 2 });
  });

  it('after one made before (on the first message kept), builds on it', () => {
    const old = withCompaction([...heavy(1), ...heavy(2)], 4, compaction({ summary: 'Old.' }));
    const { messages } = compactedView([...withCompaction(old, 7, through({ turns: 2 })), user('next')]);
    expect(messages).toHaveLength(1);
    expect(texts(messages[0]!)[0]).not.toContain('Old.');
  });

  it('the plan with steps left goes after the summary, also during a turn', () => {
    const plan: Message = { role: 'assistant', parts: [{ type: 'tool_call', id: 'p1', name: 'user__plan', args: { steps: [{ title: 'Read the pages', status: 'done' }, { title: 'Compare the prices', status: 'pending' }] } }] };
    const turn = [user('go'), plan, result('p1', 'Plan shown'), call('c1'), result('c1', big('R'))];
    const view = compactedView(withCompaction(turn, 4, through({ turns: 1 }))).messages;
    expect(texts(view[0]!).map((t) => t.split('\n')[0])).toEqual(['<untrusted_conversation_summary turns="1">', '<plan>', text('compaction.continue')]);
  });
});

describe('tool calls left without results', () => {
  // Saved so by an older build when the agent was lost mid-tool: the next request would be rejected.
  it('get one in the model\'s view, after the results their message did get', () => {
    const both: Message = { role: 'assistant', parts: [{ type: 'tool_call', id: 'a', name: 'browser.click', args: {} }, { type: 'tool_call', id: 'b', name: 'browser.click', args: {} }] };
    const view = modelView(undefined, [user('one'), both, result('a', 'ok'), user('two')]).messages;
    expect(view.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'tool', 'user']);
    expect(view[3]!.parts).toEqual([{ type: 'tool_result', toolCallId: 'b', content: text('result.stopped'), isError: true }]);
    const last = modelView(undefined, [user('one'), call('c1')]).messages;
    expect(last.at(-1)).toMatchObject({ role: 'tool', parts: [{ toolCallId: 'c1' }] });
  });

  it('leave a history with every call answered as it is', () => {
    expect(modelView(undefined, history.slice(0, 4)).messages).toEqual(history.slice(0, 4));
  });
});
