import { describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
const { ALL_PARTS, compactedView, failedArgsKept, KEEP_FAILED_ARGS, KEEP_FAILED_TOTAL, seenWhole, summaryInput, SUMMARY_RESULT_CHARS, trimMessages, trimmedAt, withCompaction } = await import('../src/context/compaction');
const { SKILL_MENTION_SOURCE } = await import('../src/context/sources');
const { text } = await import('../src/core/model-texts');
const { toOpenAIMessages } = await import('../src/providers/wire');
type Message = import('../src/core/types').Message;
type Compaction = import('../src/core/types').Compaction;

// Compaction also leaves out the model's long replies (their start kept), long call arguments, and site skills and memory attached earlier.
const note = (what: string, chars: number) => text('compaction.trimmed', { what, chars: chars.toLocaleString('en-US') });
const long = (c: string, n: number) => c.repeat(n);
const ask: Message = { role: 'user', parts: [{ type: 'text', text: long('u', 2000) }, { type: 'text', context: 'skill', source: 'shop-buy', text: long('s', 2000) }, { type: 'text', context: 'memory', source: 'memory:example.com', text: long('m', 640) }, { type: 'text', context: 'skill', source: `${SKILL_MENTION_SOURCE}summarize`, text: long('k', 500) }, { type: 'text', context: 'skill', text: 'short reminder' }] };
const call: Message = { role: 'assistant', parts: [{ type: 'text', text: long('r', 5000) }, { type: 'tool_call', id: 'c1', name: 'custom_tools.save', args: { script: long('x', 3000) } }, { type: 'tool_call', id: 'c2', name: 'browser.click', args: { ref: 'ref_1' } }] };
const short: Message = { role: 'assistant', parts: [{ type: 'text', text: long('a', 1400) }] };

describe('compaction, the other long parts', () => {
  it('keeps the start of a long reply, and leaves out long arguments, site skills and memory', () => {
    const [user, model, kept] = trimMessages([ask, call, short], ALL_PARTS);
    expect(user!.parts[0]).toEqual(ask.parts[0]); // your text stays
    expect(user!.parts[1]).toMatchObject({ context: 'skill', source: 'shop-buy', text: note('the site skill shop-buy', 2000) });
    expect(user!.parts[2]).toMatchObject({ text: note('memory items', 640) });
    expect(user!.parts[3]).toMatchObject({ text: note('the skill summarize', 500) });
    expect(user!.parts[4]).toEqual(ask.parts[4]);
    expect(model!.parts[0]).toEqual({ type: 'text', text: `${long('r', 1000)}\n${note('the rest of this reply', 4000)}` });
    const args = JSON.stringify(call.parts[1]!.type === 'tool_call' && call.parts[1]!.args).length;
    expect(model!.parts[1]).toMatchObject({ id: 'c1', name: 'custom_tools.save', args: { left_out: note('the arguments of this call', args) } });
    expect(model!.parts[2]).toEqual(call.parts[2]); // short arguments stay
    expect(kept).toEqual(short); // a reply this short stays whole
  });

  it('keeps the arguments of a call that failed, until its tool works', () => {
    const save = (id: string, size: number): Message => ({ role: 'assistant', parts: [{ type: 'tool_call', id, name: 'custom_tools.save', args: { tool: { name: 'a.b', code: long('x', size) } } }] });
    const answer = (id: string, isError: boolean): Message => ({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content: isError ? 'Missing required argument(s): name' : 'Saved.', ...(isError && { isError }) }] });
    const argsOf = (m: Message) => (m.parts[0] as { args: unknown }).args;
    const failed = [save('f1', 3000), answer('f1', true), save('f2', 9000), answer('f2', true)];
    const [first, , huge] = trimMessages(failed, ALL_PARTS);
    expect(argsOf(first!)).toEqual(argsOf(failed[0]!)); // what it sent, for it to see what to change
    expect(argsOf(huge!)).toHaveProperty('left_out'); // but not at any size
    // Once the tool has worked, the earlier failure is as any other call.
    const [solved] = trimMessages([...failed, save('ok', 500), answer('ok', false)], ALL_PARTS);
    expect(argsOf(solved!)).toHaveProperty('left_out');
    // Beside a call of another tool that worked: only the failed one's stay.
    const read: Message = { role: 'assistant', parts: [{ type: 'tool_call', id: 'c1', name: 'web.read', args: { url: long('u', 3000) } }] };
    const mixed = trimMessages([save('f1', 3000), answer('f1', true), read, answer('c1', false)], ALL_PARTS);
    expect(argsOf(mixed[0]!)).toEqual(argsOf(failed[0]!));
    expect(argsOf(mixed[2]!)).toMatchObject({ left_out: expect.stringContaining('the arguments of this call') as string });
  });

  it('judges a failure by the whole history, and keeps at most KEEP_FAILED_TOTAL of failed arguments, the latest first', () => {
    const save = (id: string, size: number): Message => ({ role: 'assistant', parts: [{ type: 'tool_call', id, name: 'custom_tools.save', args: { code: long('x', size) } }] });
    const answer = (id: string, isError: boolean): Message => ({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content: isError ? 'Invalid.' : 'Saved.', ...(isError && { isError }) }] });
    const argsOf = (m: Message) => (m.parts[0] as { args: unknown }).args;
    const failed = [save('f1', 3000), answer('f1', true)];
    const history = [...failed, save('ok', 500), answer('ok', false)];
    // Only the start trimmed (a compaction's or a squeeze's prefix): the later success still counts.
    expect(failedArgsKept(history)).toEqual(new Set());
    expect(argsOf(trimMessages(failed, ALL_PARTS, failedArgsKept(history))[0]!)).toHaveProperty('left_out');
    expect(argsOf(trimmedAt([...history, ask], 4, ALL_PARTS).trimmed[0]!)).toHaveProperty('left_out');
    // Many failures: the latest kept whole, up to the overall cap.
    const many = [1, 2, 3, 4, 5].flatMap((n) => [save(`f${n}`, 5000), answer(`f${n}`, true)]);
    expect([...failedArgsKept(many)]).toEqual(['f5', 'f4']);
    expect(KEEP_FAILED_TOTAL).toBeGreaterThanOrEqual(2 * KEEP_FAILED_ARGS);
  });

  it('leaves them as they are for a compaction made before it knew them', () => {
    const old: Compaction = { at: 1, turns: 1, trimmed: { pages: true, toolResults: true, screenshots: true }, before: 1, after: 1 };
    const now = { role: 'user' as const, parts: [{ type: 'text' as const, text: 'next' }], compaction: old };
    const sent = compactedView([ask, call, now]).messages;
    expect(sent[0]!.parts[1]).toEqual(ask.parts[1]);
    expect(sent[1]).toEqual(call);
  });

  it('sends a site skill it left out again, as what the model still sees no longer has it', () => {
    const compaction: Compaction = { at: 1, turns: 1, trimmed: ALL_PARTS, before: 1, after: 1 };
    const seen = seenWhole([ask, call, { role: 'user', parts: [{ type: 'text', text: 'next' }], compaction }]);
    expect(seen.flatMap((m) => m.parts).some((p) => p.type === 'text' && p.source === 'shop-buy')).toBe(false);
  });

  it('sends a call\'s arguments without the origin marks its note may carry', () => {
    const marked: Message = { role: 'assistant', parts: [{ type: 'tool_call', id: 'c1', name: 'browser__find', args: { left_out: '[\uE002the arguments\uE003 left out]' } }] };
    const wire = toOpenAIMessages(undefined, [marked]) as { tool_calls?: { function: { arguments: string } }[] }[];
    expect(wire[0]!.tool_calls![0]!.function.arguments).toBe('{"left_out":"[the arguments left out]"}');
  });
});

describe('what the model that summarizes reads', () => {
  const user = (t: string): Message => ({ role: 'user', parts: [{ type: 'text', text: t }] });
  const reply: Message = { role: 'assistant', parts: [{ type: 'text', text: long('r', 5000) }, { type: 'tool_call', id: 'c1', name: 'web.read', args: { url: 'https://example.com' } }] };
  const result: Message = { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'c1', content: long('d', 6000) }] };
  const small: Message = { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'c1', content: 'price: 12' }] };

  it('gets the replies whole and the start of each tool result, not a note of it', () => {
    const { earlier, messages } = summaryInput([user('one'), reply, result, user('two')], 3, ALL_PARTS);
    expect(earlier).toEqual([]);
    expect(messages[1]!.parts[0]).toEqual(reply.parts[0]);
    expect(messages[2]!.parts[0]).toMatchObject({ content: long('d', SUMMARY_RESULT_CHARS) + text('result.truncated') });
    expect(summaryInput([user('one'), reply, small, user('two')], 3, ALL_PARTS).messages[2]).toEqual(small);
  });

  it('gives the summary of an earlier compaction apart', () => {
    const compaction: Compaction = { at: 1, turns: 1, trimmed: ALL_PARTS, before: 10, after: 5, summary: 'what was said before' };
    const history = withCompaction([user('one'), user('two'), reply, small, user('three')], 1, compaction);
    const { earlier, messages } = summaryInput(history, 4, ALL_PARTS);
    expect(earlier).toEqual([{ role: 'user', parts: [expect.objectContaining({ context: 'summary', text: text('compaction.summary', { turns: '1', summary: 'what was said before' }) })] }]);
    expect(messages[0]!.parts).toEqual([{ type: 'text', text: 'two' }]);
    expect(messages).toHaveLength(3);
  });
});
