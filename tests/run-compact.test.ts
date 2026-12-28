// A run compacting its own conversation between two steps (background/run-compact): when the model asks
// (chat.compact) and on its own at the threshold, with the summary a model writes.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
const summarize = vi.fn();
vi.mock('../src/background/summarize', () => ({ summarize }));
const { runCompaction } = await import('../src/background/run-compact');
const { compactAsked, compactedView, withCompaction } = await import('../src/context/compaction');
const { ToolRegistry } = await import('../src/core/tool-registry');
type Message = import('../src/core/types').Message;
type Settings = import('../src/storage/settings-types').Settings;
type ProviderConfig = import('../src/storage/settings-types').ProviderConfig;

const BIG = 'row of the page with a price. '.repeat(400); // ~3k tokens
const user = (t: string): Message => ({ role: 'user', parts: [{ type: 'text', text: t }] });
const reply = (t: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text: t }] });
const call = (id: string, name = 'web__read', args: unknown = {}): Message => ({ role: 'assistant', parts: [{ type: 'tool_call', id, name, args }] });
const result = (id: string, content: string, isError?: boolean): Message => ({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content, ...(isError && { isError }) }] });

const cfg = { id: 'p1', name: 'P', baseURL: 'https://llm.example.com/v1', apiKey: '', defaultModel: 'm' } as ProviderConfig;
const settings = (compaction: Settings['compaction'] = {}) => ({ providers: [cfg], compaction }) as unknown as Settings;
const tools = (offered = true) => {
  const registry = new ToolRegistry();
  if (offered) registry.register({ name: 'chat.compact', description: 'compact', inputSchema: {}, source: 'user', effect: 'read', run: async () => ({ type: 'text', text: 'ok' }) });
  return registry;
};
const signal = () => new AbortController().signal;
// Two turns done and a third reading pages.
const working = [user('one'), reply('ok'), user('two'), reply('ok'), user('compare the prices'), call('c1'), result('c1', BIG), call('c2'), result('c2', BIG)];
const asking = (args: unknown = {}, failed = false) => [...working, call('k1', 'chat__compact', args), result('k1', failed ? 'no' : 'ok', failed)];

beforeEach(() => {
  summarize.mockReset();
  summarize.mockResolvedValue({ summary: 'They compared two pages.' });
});

describe('compactAsked', () => {
  it("is the step's chat.compact call that worked, with its instructions", () => {
    expect(compactAsked(asking())).toEqual({});
    expect(compactAsked(asking({ instructions: ' keep the prices ' }))).toEqual({ instructions: 'keep the prices' });
    expect(compactAsked(asking({}, true))).toBeUndefined();
    expect(compactAsked(working)).toBeUndefined();
    expect(compactAsked([...asking(), call('c3'), result('c3', 'x')])).toBeUndefined(); // an earlier step's: done then
  });
});

describe('a run compacting between steps', () => {
  const target = { cfg, model: 'm', window: 100_000 };

  it('when the model asks: everything so far summarized by the chat\'s model, with its instructions, on the results', async () => {
    const messages = asking({ instructions: 'keep the prices' });
    const { compaction, note } = await runCompaction(settings(), target, tools(), 'conv')(messages, () => 9_000, signal());
    expect(note).toBeUndefined();
    expect(compaction).toMatchObject({ through: true, turns: 3, summary: 'They compared two pages.', instructions: 'keep the prices', ranAfter: messages.length - 1 });
    expect(compaction!.after).toBeLessThan(compaction!.before / 10);
    expect(summarize).toHaveBeenCalledTimes(1);
    const [request, passed] = summarize.mock.calls[0]!;
    expect(request).toMatchObject({ providerId: 'p1', model: 'm', maxWords: 1500, instructions: 'keep the prices', conversationId: 'conv' });
    expect(request.transcript).toContain('compare the prices');
    expect(passed).toBeInstanceOf(AbortSignal);
    // What the next request carries: the summary, the turns it hides, and to go on.
    const view = compactedView(withCompaction(messages, messages.length - 1, compaction!)).messages;
    expect(view).toHaveLength(1);
    expect(view[0]!.parts.map((p) => (p.type === 'text' ? p.text : ''))[0]).toContain('t1 to t3');
  });

  it('on its own once the window is nearly full (95%), not under it whatever the threshold, nor with Compact on its own off or no window', async () => {
    const compact = (s: Settings, used: number, t = target) => runCompaction(s, t, tools(), 'conv')(working, () => used, signal());
    expect(await compact(settings(), 94_000)).toEqual({}); // past the threshold (80%), which is for before a message
    expect((await compact(settings(), 95_000)).compaction).toMatchObject({ through: true, turns: 3, summary: 'They compared two pages.' });
    expect(await compact(settings({ threshold: 50 }), 94_000)).toEqual({});
    expect(await compact(settings({ threshold: 99 }), 98_000)).toEqual({}); // a higher threshold stays
    expect((await compact(settings({ threshold: 99 }), 99_000)).compaction).toBeDefined();
    expect(await compact(settings({ auto: false }), 99_000)).toEqual({});
    expect(await compact(settings(), 99_000, { cfg, model: 'm', window: undefined as unknown as number })).toEqual({});
  });

  it('the model\'s call compacts with Compact on its own off too, but not a tool it is not offered', async () => {
    expect((await runCompaction(settings({ auto: false }), target, tools(), 'conv')(asking(), () => 1_000, signal())).compaction).toBeDefined();
    expect(await runCompaction(settings(), target, tools(false), 'conv')(asking(), () => 1_000, signal())).toEqual({});
  });

  it('not on its own again right after one: the summary alone may be over the threshold', async () => {
    const compact = runCompaction(settings(), target, tools(), 'conv');
    const { compaction } = await compact(working, () => 96_000, signal());
    const after = [...withCompaction(working, working.length - 1, compaction!), call('c3'), result('c3', BIG)];
    expect(await compact(after, () => 96_000, signal())).toEqual({});
    const later = [...after, call('c4'), result('c4', BIG), call('c5'), result('c5', BIG), call('c6'), result('c6', BIG)];
    expect((await compact(later, () => 96_000, signal())).compaction).toMatchObject({ turns: 3 });
  });

  it('the summary by the model set in Settings → Compaction', async () => {
    await runCompaction(settings({ providerId: 'p2', model: 'small' }), target, tools(), 'conv')(asking(), () => 1_000, signal());
    expect(summarize.mock.calls[0]![0]).toMatchObject({ providerId: 'p2', model: 'small' });
  });

  it('a summary that fails: trimmed only, and the chat is told', async () => {
    summarize.mockResolvedValue({ error: 'Provider not configured' });
    const { compaction, note } = await runCompaction(settings(), target, tools(), 'conv')(asking(), () => 9_000, signal());
    expect(compaction).toMatchObject({ through: true, turns: 3 });
    expect(compaction!.summary).toBeUndefined();
    expect(note).toBe('Not summarized (Provider not configured): the conversation so far goes trimmed only.');
  });

  it('summaries off: trimmed without asking a model; a run stopped while it summarized: nothing', async () => {
    expect((await runCompaction(settings({ summarize: false }), target, tools(), 'conv')(asking(), () => 9_000, signal())).compaction).toMatchObject({ through: true });
    expect(summarize).not.toHaveBeenCalled();
    const stop = new AbortController();
    summarize.mockImplementation(async () => {
      stop.abort();
      return { summary: 'late' };
    });
    expect(await runCompaction(settings(), target, tools(), 'conv')(asking(), () => 9_000, stop.signal)).toEqual({});
  });
});
