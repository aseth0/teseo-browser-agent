// A run is stopped from the moment it is asked for: a Stop, or a newer run, while its tabs are being
// held never lets it start, and it never stops the newer one.
import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeEvent, fakePort, fakeStorage } from './fakes/browser';

const onConnect = fakeEvent<(port: ReturnType<typeof fakePort>) => void>();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(fakeStorage(), { runtime: { id: 'ext-id', getURL: (path: string) => 'chrome-extension://ext-id/' + path.replace(/^\//, ''), onConnect, getPlatformInfo: async () => ({}) }, action: { setBadgeText: async () => undefined, setBadgeBackgroundColor: async () => undefined }, notifications: { create: async () => '', clear: async () => true } }) }));
const runAgent = vi.fn(async (_msg: unknown, _opts: { signal: AbortSignal; send: (m: unknown) => void }) => undefined);
vi.mock('../src/background/agent-run', () => ({ runAgent }));
// Each run's tabs held when the test says so.
const holding: (() => void)[] = [];
vi.mock('../src/watches/tab-holds', () => ({
  tabHolds: { holdForRun: () => new Promise<() => Promise<void>>((resolve) => holding.push(() => resolve(async () => undefined))) },
}));

const { PORT_NAME } = await import('../src/core/protocol');
const { createSessions } = await import('../src/background/session');
const { answerWaiting, waitingNow } = await import('../src/background/alerts');
const sessions = createSessions(vi.fn());

// The side panel; with a tab, the chat floating on that tab's page (floating.html in a frame of it).
const panel = (tab?: { id: number }) => {
  const port = fakePort(PORT_NAME, tab ? { url: 'chrome-extension://ext-id/floating.html', tab, frameId: 3 } : { url: 'chrome-extension://ext-id/sidepanel.html' });
  onConnect.emit(port);
  return port;
};
const run = { type: 'run', history: [], conversationId: 'c1' };

describe('a run', () => {
  it('an action it asks, answered from the toolbar popup: Allow this once, and the card goes from its chat', async () => {
    holding.length = 0;
    runAgent.mockClear();
    let reply: Promise<unknown> | undefined;
    runAgent.mockImplementationOnce(async (_msg, opts) => {
      const { questions } = opts as unknown as { questions: { ask: (q: (id: string) => unknown, fallback: unknown) => Promise<unknown> } };
      reply = questions.ask((id) => ({ type: 'confirm', id, summary: 'Click "Buy"', host: 'shop.example.com' }), { decision: 'deny' });
      await reply;
      return undefined;
    });
    const port = panel();
    port.onMessage.emit({ ...run, conversationId: 'c-popup' });
    holding.shift()!();
    await vi.waitFor(() => expect(waitingNow()).toHaveLength(1));
    const { id, answerable } = waitingNow()[0]!;
    expect(answerable).toBe(true);
    expect(answerWaiting(id, true)).toBe(true);
    expect(await reply).toEqual({ decision: 'allow' });
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'user-closed', id });
    expect(waitingNow()).toEqual([]);
  });

  it('stopped while its tabs are held, never starts', async () => {
    holding.length = 0;
    runAgent.mockClear();
    const port = panel();
    port.onMessage.emit(run);
    port.onMessage.emit({ type: 'stop' });
    holding.shift()!();
    await new Promise((r) => setTimeout(r));
    expect(runAgent).not.toHaveBeenCalled();
  });

  it('replaced while its tabs are held, never starts nor stops the newer one', async () => {
    holding.length = 0;
    runAgent.mockClear();
    const port = panel();
    port.onMessage.emit(run);
    port.onMessage.emit(run);
    const [older, newer] = holding.splice(0);
    newer!();
    await vi.waitFor(() => expect(runAgent).toHaveBeenCalledTimes(1));
    older!();
    await new Promise((r) => setTimeout(r));
    expect(runAgent).toHaveBeenCalledTimes(1);
    expect(runAgent.mock.calls[0]![1].signal.aborted).toBe(false);
  });

  it('knows of a plan taken away while it goes, and a chat that takes it over is told', async () => {
    holding.length = 0;
    runAgent.mockClear();
    let finish = () => {};
    runAgent.mockImplementationOnce(() => new Promise<undefined>((resolve) => (finish = () => resolve(undefined))));
    const floating = { id: 7 }; // only the chat floating on a tab takes a run over
    const port = panel(floating);
    port.onMessage.emit({ ...run, conversationId: 'c2' });
    holding.shift()!();
    await vi.waitFor(() => expect(runAgent).toHaveBeenCalledTimes(1));
    port.onMessage.emit({ type: 'plan-dismissed', id: 'p1' });
    await new Promise((r) => setTimeout(r));
    const seen = (runAgent.mock.calls[0]![1] as unknown as { dismissedPlans: ReadonlySet<string> }).dismissedPlans;
    expect(seen.has('p1')).toBe(true);
    port.onDisconnect.emit(port);
    const next = panel(floating);
    next.onMessage.emit({ type: 'attach', conversationId: 'c2' });
    await vi.waitFor(() => expect(next.postMessage).toHaveBeenCalledWith({ type: 'plan-dismissed', id: 'p1' }));
    finish();
  });

  // The agent took the tab to a page where the chat cannot float again (its frames run nothing: an
  // image its server sandboxed): the side panel takes its run over once the widget there handed it.
  it('away from a page where the chat cannot float, is taken over by the side panel it was handed to, and only by it', async () => {
    holding.length = 0;
    runAgent.mockClear();
    let finish = () => {};
    runAgent.mockImplementationOnce(() => new Promise<undefined>((resolve) => (finish = () => resolve(undefined))));
    const floating = { id: 9 };
    const port = panel(floating);
    const history = [{ role: 'user', parts: [{ type: 'text', text: 'open the photo' }] }];
    port.onMessage.emit({ ...run, conversationId: 'c3', history, agentId: 'helper' });
    holding.shift()!();
    await vi.waitFor(() => expect(runAgent).toHaveBeenCalledTimes(1));
    port.onDisconnect.emit(port); // the page under it went away
    // Not handed yet: the side panel cannot take it.
    const early = panel();
    early.onMessage.emit({ type: 'attach', conversationId: 'c3' });
    await new Promise((r) => setTimeout(r));
    expect(early.postMessage).not.toHaveBeenCalled();
    expect(sessions.awayToPanel(8)).toBeUndefined(); // another tab's
    expect(sessions.awayToPanel(9)).toEqual({ conversationId: 'c3', history, agentId: 'helper' });
    const side = panel();
    side.onMessage.emit({ type: 'attach', conversationId: 'c3' });
    await vi.waitFor(() => expect(side.postMessage).toHaveBeenCalledWith({ type: 'resume', history }));
    // The side panel's now: the floating chat's tab closing does not stop it.
    sessions.stopFloating(9);
    expect((runAgent.mock.calls[0]![1] as { signal: AbortSignal }).signal.aborted).toBe(false);
    finish();
  });

  it("sends each event back with its run's number, and none to a panel that sent none", async () => {
    holding.length = 0;
    runAgent.mockClear();
    runAgent.mockImplementation(async (_msg, { send }) => void send({ type: 'status', text: 'Reading' }));
    const port = panel();
    port.onMessage.emit({ ...run, runId: 7 });
    holding.shift()!();
    await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalledWith({ type: 'status', text: 'Reading', runId: 7 }));
    port.onMessage.emit(run);
    holding.shift()!();
    await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalledWith({ type: 'status', text: 'Reading' }));
    runAgent.mockReset();
    runAgent.mockImplementation(async () => undefined);
  });

  it('sends the error of a run replaced meanwhile with its own number, not the newer one\'s', async () => {
    holding.length = 0;
    runAgent.mockClear();
    let fail = () => {};
    runAgent.mockImplementationOnce(() => new Promise<undefined>((_resolve, reject) => (fail = () => reject(new Error('Boom')))));
    const port = panel();
    port.onMessage.emit({ ...run, runId: 1 });
    holding.shift()!();
    await vi.waitFor(() => expect(runAgent).toHaveBeenCalledTimes(1));
    port.onMessage.emit({ ...run, runId: 2 });
    fail();
    await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalledWith({ type: 'error', error: 'Boom', runId: 1 }));
    holding.shift()!();
  });
});

// A scheduled task's run starts with no chat (background/scheduled): it saves its conversation itself until a
// chat opens it, says when it waits for the user, and goes on away when that chat closes.
describe('a run with no chat', () => {
  it('runs away, waits, is taken over by any chat that opens it, and goes on once that chat closes', async () => {
    holding.length = 0;
    runAgent.mockReset();
    let finish = () => {};
    let ask = () => {};
    runAgent.mockImplementationOnce((_msg, opts) => {
      const { send, questions } = opts as unknown as { send: (m: unknown) => void; questions: { ask: (make: (id: string) => unknown, fallback: unknown) => Promise<unknown> } };
      ask = () => void questions.ask((id) => ({ type: 'confirm', id, tool: 'browser.click', summary: 'Click "Add to cart"', host: 'shop.example.com' }), { decision: 'deny' });
      send({ type: 'message', message: { role: 'assistant', parts: [{ type: 'text', text: 'Checking the price' }] } });
      return new Promise<undefined>((resolve) => (finish = () => resolve(undefined)));
    });
    const states: string[] = [];
    const saved: number[] = [];
    const history = [{ role: 'user', parts: [{ type: 'text', text: 'The price changed' }] }];
    const started = sessions.runAway({
      taskId: 't1',
      msg: { type: 'run', history, conversationId: 'sched-1', providerId: 'p', model: 'm', includePage: false } as never,
      extras: { modelFrom: 0, policy: 'auto' },
      onState: (s) => void states.push(s),
      save: async (h) => void saved.push(h.length),
    });
    expect(started).toBe(true);
    // Its session runs already: a second one is refused.
    expect(sessions.runAway({ taskId: 't1', msg: { type: 'run', history, conversationId: 'sched-1' } as never, extras: {}, onState: () => {}, save: async () => {} })).toBe(false);
    holding.shift()!();
    await vi.waitFor(() => expect(runAgent).toHaveBeenCalledTimes(1));
    expect((runAgent.mock.calls[0]![1] as unknown as { away: unknown }).away).toEqual({ modelFrom: 0, policy: 'auto' });
    expect(saved[0]).toBe(1); // saved as it starts
    ask();
    await vi.waitFor(() => expect(states).toContain('waiting'));
    expect(saved.at(-1)).toBe(2); // saved once it waits: with the model's message
    // The side panel (not a floating chat, not handed) takes it over all the same.
    const side = panel();
    side.onMessage.emit({ type: 'attach', conversationId: 'sched-1' });
    await vi.waitFor(() => expect(side.postMessage).toHaveBeenCalledWith({ type: 'resume', history }));
    const card = side.postMessage.mock.calls.map((c: unknown[]) => c[0] as { type: string; id?: string }).find((m) => m.type === 'confirm');
    expect(card?.id).toBeTruthy();
    side.onMessage.emit({ type: 'confirm-reply', id: card!.id, decision: 'allow' });
    await vi.waitFor(() => expect(states.at(-1)).toBe('working'));
    // Its chat closes: the run goes on.
    side.onDisconnect.emit(side);
    expect((runAgent.mock.calls[0]![1] as { signal: AbortSignal }).signal.aborted).toBe(false);
    const before = saved.length;
    finish();
    await vi.waitFor(() => expect(states.at(-1)).toBe('done'));
    await vi.waitFor(() => expect(saved.length).toBe(before + 1)); // saved here: no chat has it
    runAgent.mockImplementation(async () => undefined);
  });
});
