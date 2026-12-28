// The agents a chat started in the background (agent.start outside the Agents Panel): hosted by the
// chat's session, each with its own turns, questions and saved conversation; the chat is told how they
// are and, a while after one settles without an agent.wait being told, given a notice.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noPhases } from '../src/core/phases';
import type { BackgroundToPanel } from '../src/core/protocol';
import type { ChatEvent, LLMProvider } from '../src/core/types';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
// Each tab's address: the shop's item page, unless a test moved it.
const urls = new Map<number, string>();
const gone = new Set<number>(); // closed by the user
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage, { tabs: { get: async (id: number) => {
  if (gone.has(id)) throw new Error('No tab with id');
  return { id, url: urls.get(id) ?? 'https://shop.example.com/item', status: 'complete' };
}, update: async () => undefined } }) }));
vi.mock('../src/page/bridge', async (original) => ({ ...(await original<typeof import('../src/page/bridge')>()), waitForLoad: async () => undefined }));
vi.mock('../src/providers/provider-access', () => ({ reachOrAsk: async () => true }));
let script: ChatEvent[] | Error = [];
const next: ChatEvent[][] = []; // the requests' answers before `script`, in turn
// Held: each request waits until let go, or its run stops.
let gate: Promise<void> | undefined;
vi.mock('../src/providers/registry', () => ({
  createProvider: (): LLMProvider => ({
    listModels: async () => [],
    async *chat(_req, signal) {
      if (gate) await Promise.race([gate, new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))]);
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const now = next.shift() ?? script;
      if (now instanceof Error) throw now;
      yield* now;
    },
  }),
}));
const tabs = { opened: [] as string[], closed: [] as number[] };
vi.mock('../src/page/background-tab', () => ({
  LOAD_TIMEOUT_MS: 0,
  createBackgroundTab: async (url: string) => {
    tabs.opened.push(url);
    return 77;
  },
  closeBackgroundTab: async (id: number) => void tabs.closed.push(id),
}));
const { createStartedAgents, WAITING_GRACE_MS } = await import('../src/background/started-agents');
const { GRACE_MS } = await import('../src/manager/notices');
const { navigateTool } = await import('../src/tools/browser/write-tools');
const { ToolRegistry } = await import('../src/core/tool-registry');
const { newAgentProfile } = await import('../src/agents/profiles');
const { blacklistGate } = await import('../src/word-blacklist/gate');
const { listConversations, loadConversation } = await import('../src/history/store');
type RunScope = import('../src/background/run-setup').RunScope;

const target = { cfg: { id: 'main', name: 'Main', baseURL: 'https://llm.test/v1', apiKey: '', defaultModel: 'big' }, model: 'big' };
const settings = { providers: [target.cfg], systemPrompt: '' };
const run = (conversationId = 'conv-1', more: object = {}): RunScope => ({
  msg: { type: 'run', history: [], providerId: 'main', model: 'big', tabId: 5, conversationId, ...more }, conversationId,
  settings, all: new ToolRegistry(), agents: [], allSkills: [], allTemplates: [], allMemory: [], logMode: 'off', listedUrl: undefined,
  inConversation: undefined, askAccess: async () => true, runSubAgent: async () => ({ type: 'text', text: '' }), blacklist: blacklistGate(undefined), phases: noPhases,
  signal: new AbortController().signal, send: () => undefined, questions: {} as never, interact: async () => ({}) as never,
} as unknown as RunScope);
const worker = { ...newAgentProfile(), id: 'w', name: 'Worker' };
const task = (title: string) => ({ text: `The agent "Default" asks you: ${title}`, shown: title, title });
const answer = (s: string): ChatEvent[] => [{ type: 'text-delta', text: s }, { type: 'done', stopReason: 'stop' }];
const calling: ChatEvent[] = [{ type: 'tool-call', id: 'x', name: 'nowhere__tool', args: {} }, { type: 'done', stopReason: 'tool_calls' }];

let sent: BackgroundToPanel[] = [];
const of = <T extends BackgroundToPanel['type']>(type: T) => sent.filter((m): m is Extract<BackgroundToPanel, { type: T }> => m.type === type);
const states = () => of('agents').at(-1)?.agents.map((a) => a.state);
const made: ReturnType<typeof createStartedAgents>[] = [];
const make = () => {
  const agents = createStartedAgents({ send: (m) => void sent.push(m), changed: () => undefined, askUser: () => async () => ({ dismissed: true }) });
  made.push(agents);
  return agents;
};

beforeEach(() => {
  vi.useFakeTimers();
  storage.reset();
  secrets.data.clear();
  sent = [];
  tabs.opened.length = tabs.closed.length = 0;
  urls.clear();
  gone.clear();
  next.length = 0;
  gate = undefined;
  script = answer('All found.\nDid: looked.\nNot done or not verified: nothing');
});
afterEach(() => {
  for (const agents of made.splice(0)) agents.stopAll(); // those a test left working
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('agents started in the background of a chat', () => {
  it('starts one at once, tells the chat as it works and ends, and gives its answer to agent.wait', async () => {
    const host = make().host(run(), target);
    const started = await host.start({ agent: worker, message: task('Compare the prices'), max: 3 });
    expect(started).toEqual({ row: expect.stringMatching(/^[0-9a-f]{8}$/) });
    expect(of('agents')[0]!.agents).toMatchObject([{ agent: 'Worker', title: 'Compare the prices', state: 'working' }]);
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    // Its session, for the chat to show: its conversation as its turn starts, its messages as they come, its end.
    const row = (started as { row: string }).row;
    expect(of('agent-session')[0]).toMatchObject({ row, working: true, conversation: expect.any(String) });
    expect(of('agent-session')[0]!.history.at(-1)!.role).toBe('user');
    expect(of('agent-event').some((e) => e.row === row && e.event.type === 'message' && e.event.message.role === 'assistant')).toBe(true);
    expect(of('agent-end')).toEqual([{ type: 'agent-end', row }]);
    expect(of('agents').at(-1)!.agents[0]!.agentId).toBe('w'); // its agent, for its session shown as a chat with it
    expect(of('agents').at(-1)!.agents[0]!.callId).toBeUndefined();
    const rows = await host.rows();
    expect(rows).toMatchObject([{ agent: 'Worker', state: 'done', answer: expect.stringContaining('All found.') }]);
  });

  it('the user writes to one from its session: it reads the message as written, in a turn of its own', async () => {
    const agents = make();
    const host = agents.host(run(), target);
    const { row } = (await host.start({ agent: worker, message: task('Compare the prices'), max: 3 })) as { row: string };
    // While it works: what it waits for, and since when.
    expect(of('agents')[0]!.agents[0]).toMatchObject({ state: 'working', on: 'model', stepAt: expect.any(Number) });
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    expect(of('agents').at(-1)!.agents[0]).not.toHaveProperty('stepAt');
    expect(agents.say(row, '  And the shipping?  ', [{ type: 'text', text: 'the price list', context: 'file' } as never])).toBe(true);
    await vi.waitFor(async () => expect((await host.rows())![0]!.conversation).toBeTruthy());
    const id = (await host.rows())![0]!.conversation!;
    await vi.waitFor(async () => {
      const users = (await loadConversation(id))!.history.filter((m) => m.role === 'user');
      expect(users).toHaveLength(2);
      expect(JSON.stringify(users[1])).toContain('And the shipping?');
      expect(JSON.stringify(users[1])).toContain('the price list'); // what was attached goes with it
    });
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    // Nothing to say, or no such row: not given.
    expect(agents.say(row, '   ')).toBe(false);
    expect(agents.say('nope', 'Hello')).toBe(false);
  });

  it('saves its conversation in the history under the one that started it, and says its id', async () => {
    const host = make().host(run(), target);
    await host.start({ agent: worker, message: task('Compare the prices'), max: 3 });
    await vi.waitFor(async () => expect((await host.rows())?.[0]?.conversation).toBeTruthy());
    const id = (await host.rows())![0]!.conversation!;
    expect((await listConversations()).find((c) => c.id === id)).toMatchObject({ startedBy: 'conv-1', agent: 'Worker', agentId: 'w', title: 'Compare the prices' });
    await vi.waitFor(async () => expect((await loadConversation(id))?.history.at(-1)?.role).toBe('assistant'));
  });

  it("saves it in the chat's project, as the Agents Panel's sessions an agent starts", async () => {
    const host = make().host({ ...run('conv-1', { projectId: 'p1' }), project: { id: 'p1', name: 'Shop' } }, target);
    await host.start({ agent: worker, message: task('Compare the prices'), max: 3 });
    await vi.waitFor(async () => expect((await host.rows())?.[0]?.conversation).toBeTruthy());
    const id = (await host.rows())![0]!.conversation!;
    expect((await listConversations()).find((c) => c.id === id)).toMatchObject({ startedBy: 'conv-1', projectId: 'p1' });
  });

  it('keeps none of a temporary conversation', async () => {
    const host = make().host(run('conv-1', { temporary: true }), target);
    await host.start({ agent: worker, message: task('Compare the prices'), max: 3 });
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    expect(await listConversations()).toEqual([]);
    expect((await host.rows())?.[0]?.conversation).toBeUndefined();
  });

  it('gives the chat a notice a moment after one finishes: the signal, its row and its conversation, never its answer', async () => {
    const host = make().host(run(), target);
    const started = (await host.start({ agent: worker, message: task('Compare the prices'), max: 3 })) as { row: string };
    await vi.waitFor(() => expect(of('agents').at(-1)?.agents[0]).toMatchObject({ state: 'done', conversation: expect.any(String) }));
    expect(of('agent-notice')).toEqual([]);
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    const [notice] = of('agent-notice');
    expect(notice).toMatchObject({ row: started.row, state: 'done', shown: 'Worker · Compare the prices answered', conversation: expect.any(String) });
    expect(notice!.text).toContain(`row ${started.row}, conversation ${notice!.conversation}`);
    expect(notice!.text).not.toContain('All found.');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(of('agent-notice')).toHaveLength(1); // once per time it settles
  });

  it('gives no notice for what an agent.wait was told', async () => {
    const host = make().host(run(), target);
    await host.start({ agent: worker, message: task('Compare the prices'), max: 3 });
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    await host.rows();
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(of('agent-notice')).toEqual([]);
  });

  it('tells a failure as failed, with why', async () => {
    script = new Error('chat 500: down');
    const host = make().host(run(), target);
    await host.start({ agent: worker, message: task('Compare the prices'), max: 3 });
    await vi.waitFor(() => expect(of('agents').at(-1)?.agents[0]).toMatchObject({ state: 'failed', error: expect.stringContaining('chat 500: down') }));
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    expect(of('agent-notice')[0]).toMatchObject({ state: 'failed', shown: 'Worker · Compare the prices failed' });
    expect(of('agent-notice')[0]!.text).toContain('stopped with an error');
  });

  it('gives one that ended another turn with agent.send, and one that works its message once that turn ends', async () => {
    const host = make().host(run(), target);
    const { row } = (await host.start({ agent: worker, message: task('Compare the prices'), max: 3 })) as { row: string };
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    script = answer('Now with taxes.');
    expect(await host.send(row, { text: 'The agent "Default" says: add taxes', shown: 'add taxes' })).toEqual({ when: 'now' });
    await vi.waitFor(async () => expect((await host.rows())?.[0]).toMatchObject({ state: 'done', answer: expect.stringContaining('Now with taxes.') }));
    let open = () => {};
    gate = new Promise((resolve) => (open = resolve));
    await host.send(row, { text: 'one', shown: 'one' });
    expect(await host.send(row, { text: 'two', shown: 'two' })).toEqual({ when: 'later' });
    open();
    gate = undefined;
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    expect(await host.send('nope', { text: 'x', shown: 'x' })).toEqual({ noRow: [row] });
  });

  it('starts no more than the most allowed', async () => {
    const host = make().host(run(), target);
    await host.start({ agent: worker, message: task('One'), max: 1 });
    expect(await host.start({ agent: worker, message: task('Two'), max: 1 })).toEqual({ tooMany: 1 });
  });

  it('is waiting for the user while a question of its own waits (its step limit), named by its row', async () => {
    script = calling;
    const agents = make();
    const host = agents.host(run(), target);
    const { row } = (await host.start({ agent: worker, message: task('Book the room'), max: 3 })) as { row: string };
    await vi.waitFor(() => expect(of('more-steps')).toHaveLength(1));
    expect(of('more-steps')[0]).toMatchObject({ agent: 'Worker', row });
    expect(states()).toEqual(['waiting']);
    // A card shows in the chat itself: its agent is told only once it has waited a while.
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(of('agent-notice')).toEqual([]);
    await vi.advanceTimersByTimeAsync(WAITING_GRACE_MS);
    expect(of('agent-notice')[0]).toMatchObject({ state: 'waiting', shown: 'Worker · Book the room is waiting for you' });
    expect(of('agent-notice')[0]!.text).toContain('a card to answer in this chat');
    agents.answer(of('more-steps')[0]!.id, 'more-steps', false);
    await vi.waitFor(async () => expect((await host.rows())?.[0]).toMatchObject({ state: 'done', answer: expect.stringContaining('(It stopped at its step limit before finishing.)') }));
  });

  it('hosts an agent asked as one of them: its row while the call waits, its run under the call, its answer to the call', async () => {
    let go = () => {};
    gate = new Promise((resolve) => (go = resolve));
    const under: BackgroundToPanel[] = [];
    const host = make().host({ ...run(), send: (m: BackgroundToPanel) => void under.push(m) } as RunScope, target);
    const asked = host.ask({ agent: worker, message: task('Compare the prices'), callId: 'c1' });
    await vi.waitFor(() => expect(of('agents').at(-1)?.agents).toMatchObject([{ agent: 'Worker', title: 'Compare the prices', state: 'working' }]));
    expect(await host.rows()).toEqual([]); // not one it started: agent.wait is not told of it
    expect(await host.start({ agent: worker, message: task('Another'), max: 1 })).toEqual({ row: expect.any(String) }); // nor counted among them
    gate = undefined;
    go();
    const result = (await asked) as { text: string; isError?: boolean; trace?: unknown };
    expect(result.isError).toBeFalsy();
    expect(result.text).toContain('<untrusted_agent_answer agent="Worker">');
    expect(result.text).toContain('All found.');
    expect(result.trace).toMatchObject({ agent: 'Worker' });
    expect(under.some((m) => m.type === 'sub' && m.callId === 'c1' && m.event.type === 'message')).toBe(true);
    // It stays listed, done, with its session; its call was told, so no notice follows.
    await vi.waitFor(() => expect(of('agents').at(-1)!.agents.find((a) => a.title === 'Compare the prices')).toMatchObject({ state: 'done', conversation: expect.any(String) }));
    under.length = 0;
    sent = [];
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(of('agent-notice').filter((n) => n.shown.includes('Compare the prices'))).toEqual([]);
  });

  it('an agent asked works on the page of the chat that asked it; one started, on a blank tab of its own', async () => {
    const all = new ToolRegistry();
    all.register({ name: 'browser.find', description: 'find', inputSchema: {}, source: 'browser', effect: 'read', run: async () => ({ type: 'text', text: 'found' }) });
    all.register({ name: 'browser.go', description: 'go', inputSchema: {}, source: 'browser', effect: 'read', tabOnceAllowed: true, describe: async () => ({ summary: 'Go', url: 'https://shop.example.com/cart' }), run: async () => ({ type: 'text', text: 'there' }) });
    const finder = { ...worker, tools: ['browser.find', 'browser.go'] };
    const finding: ChatEvent[] = [{ type: 'tool-call', id: 'f', name: 'browser__find', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    const going: ChatEvent[] = [{ type: 'tool-call', id: 'g', name: 'browser__go', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    const host = make().host({ ...run(), all } as RunScope, target);
    next.push(finding);
    await host.ask({ agent: finder, message: task('Find the button') });
    expect(tabs.opened).toEqual(['https://shop.example.com/item']); // the chat's tab (5), loaded again
    // One started has no page: a read opens no empty tab, a navigation opens its own.
    next.push(finding, going);
    await host.start({ agent: finder, message: task('Find another'), max: 3 });
    await vi.waitFor(() => expect(tabs.opened).toEqual(['https://shop.example.com/item', 'about:blank']));
  });

  it('one started closes its tab once done; failed, it keeps it; written to again, it opens one anew where it was', async () => {
    const all = new ToolRegistry();
    all.register({ name: 'browser.find', description: 'find', inputSchema: {}, source: 'browser', effect: 'read', run: async () => ({ type: 'text', text: 'found' }) });
    all.register({ name: 'browser.go', description: 'go', inputSchema: {}, source: 'browser', effect: 'read', tabOnceAllowed: true, describe: async () => ({ summary: 'Go', url: 'https://shop.example.com/cart' }), run: async () => ({ type: 'text', text: 'there' }) });
    const finder = { ...worker, tools: ['browser.find', 'browser.go'] };
    const finding: ChatEvent[] = [{ type: 'tool-call', id: 'f', name: 'browser__find', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    const going: ChatEvent[] = [{ type: 'tool-call', id: 'g', name: 'browser__go', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    const agents = make();
    const host = agents.host({ ...run(), all } as RunScope, target);
    urls.set(77, 'https://shop.example.com/cart'); // where it ends
    next.push(going);
    const { row } = (await host.start({ agent: finder, message: task('Find the cart'), max: 3 })) as { row: string };
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    await vi.waitFor(() => expect(tabs.closed).toEqual([77]));
    expect(of('agents').at(-1)!.agents[0]).not.toHaveProperty('tabId');
    // Written to: its tab again, at the page it ended on.
    next.push(finding, new Error('the server went away') as never);
    expect(agents.say(row, 'And the total?')).toBe(true);
    await vi.waitFor(() => expect(states()).toEqual(['failed']));
    expect(tabs.opened).toEqual(['about:blank', 'https://shop.example.com/cart']);
    // Failed: its tab stays, for the user to see where it was; removed from the list, it goes.
    expect(tabs.closed).toEqual([77]);
    expect(of('agents').at(-1)!.agents[0]).toMatchObject({ tabId: 77 });
    agents.stop(row);
    await vi.waitFor(() => expect(tabs.closed).toEqual([77, 77]));
  });

  it('an agent asked closes its tab once its call has the answer, or it failed; written to again, it opens one anew', async () => {
    const all = new ToolRegistry();
    all.register({ name: 'browser.find', description: 'find', inputSchema: {}, source: 'browser', effect: 'read', run: async () => ({ type: 'text', text: 'found' }) });
    const finder = { ...worker, tools: ['browser.find'] };
    const finding: ChatEvent[] = [{ type: 'tool-call', id: 'f', name: 'browser__find', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    const agents = make();
    const host = agents.host({ ...run(), all } as RunScope, target);
    next.push(finding);
    await host.ask({ agent: finder, message: task('Find the button') });
    expect(tabs.closed).toEqual([77]);
    const row = of('agents').at(-1)!.agents[0]!;
    expect(row).toMatchObject({ state: 'done' });
    expect(row).not.toHaveProperty('tabId'); // its session shows no tab of it any more
    // Failed: closed as well.
    next.push(finding, new Error('the server went away') as never);
    expect(await host.ask({ agent: finder, message: task('Find it again') })).toMatchObject({ isError: true });
    expect(tabs.closed).toEqual([77, 77]);
    // The user goes on with the first in its session: a tab anew, at the page it was at.
    next.push(finding);
    expect(agents.say(row.row, 'And the other button?')).toBe(true);
    await vi.waitFor(() => expect(tabs.opened).toHaveLength(3));
    await vi.waitFor(() => expect(of('agents').at(-1)!.agents.find((a) => a.row === row.row)).toMatchObject({ state: 'done' }));
  });

  describe('a tab its agent asked to keep (browser.navigate keep_tab)', () => {
    const go = (keep?: boolean): ChatEvent[] => [{ type: 'tool-call', id: 'n', name: 'browser__navigate', args: { url: 'https://shop.example.com/cart', ...(keep !== undefined && { keep_tab: keep }) } }, { type: 'done', stopReason: 'tool_calls' }];
    const walker = { ...worker, tools: ['browser.navigate'] };
    const hosting = () => {
      const all = new ToolRegistry();
      all.register(navigateTool());
      const agents = make();
      return { agents, host: agents.host({ ...run('conv-1'), all, inConversation: { load: async () => ({ 'shop.example.com': 'auto' }), set: async () => undefined } } as unknown as RunScope, target) };
    };
    // Its answer, the timers (faked here) going on meanwhile: a navigation waits for its page to settle.
    const asking = async (host: ReturnType<typeof hosting>['host'], title: string) => {
      const answered = vi.fn();
      void host.ask({ agent: walker, message: task(title) }).then(answered);
      await vi.waitFor(() => expect(answered).toHaveBeenCalled());
    };
    const last = () => of('agents').at(-1)!.agents[0]!;

    it('stays open once an agent asked has answered, and closes when it leaves the list', async () => {
      const { agents, host } = hosting();
      next.push(go(true));
      await asking(host, 'Fill the form in');
      expect(tabs.opened).toHaveLength(1);
      expect(tabs.closed).toEqual([]);
      expect(last()).toMatchObject({ state: 'done', tabId: 77 });
      agents.stop(last().row);
      await vi.waitFor(() => expect(tabs.closed).toEqual([77]));
    });

    it('stays open once one started is done, also after a turn that does not say; closes when it leaves the list', async () => {
      const { agents, host } = hosting();
      next.push(go(true));
      const { row } = (await host.start({ agent: walker, message: task('Find the cart'), max: 3 })) as { row: string };
      await vi.waitFor(() => expect(states()).toEqual(['done']));
      next.push(go());
      agents.say(row, 'And again?');
      await vi.waitFor(() => expect(of('agent-end')).toHaveLength(2));
      await vi.waitFor(() => expect(states()).toEqual(['done']));
      expect(tabs.opened).toHaveLength(1); // the same tab
      expect(tabs.closed).toEqual([]);
      agents.stop(row);
      await vi.waitFor(() => expect(tabs.closed).toEqual([77]));
    });

    it('closes as any other once a later navigation says false', async () => {
      const { host } = hosting();
      next.push(go(true), go(false));
      await host.start({ agent: walker, message: task('Find the cart'), max: 3 });
      await vi.waitFor(() => expect(tabs.closed).toEqual([77]));
      next.push(go(true), go(false));
      await asking(host, 'Find the cart');
      expect(tabs.closed).toEqual([77, 77]);
    });

    it('closed by the user, is opened anew when the agent goes on, and no longer kept', async () => {
      const { agents, host } = hosting();
      next.push(go(true));
      await asking(host, 'Fill the form in');
      gone.add(77);
      next.push(go());
      agents.say(last().row, 'Once more');
      await vi.waitFor(() => expect(tabs.opened).toHaveLength(2));
      await vi.waitFor(() => expect(last()).toMatchObject({ state: 'done' }));
      expect(last()).not.toHaveProperty('tabId');
    });
  });

  it('stops an agent asked with the turn that asked it, or when the user stops its row: the call says so', async () => {
    gate = new Promise(() => {});
    const turn = new AbortController();
    const agents = make();
    const host = agents.host({ ...run(), signal: turn.signal } as RunScope, target);
    const asked = host.ask({ agent: worker, message: task('Compare the prices') });
    await vi.waitFor(() => expect(states()).toEqual(['working']));
    turn.abort();
    expect(await asked).toMatchObject({ isError: true, text: expect.stringContaining('was stopped') });
    expect(states()).toEqual(['stopped']);
    const again = host.ask({ agent: worker, message: task('Once more') });
    await vi.waitFor(() => expect(states()).toEqual(['stopped', 'working']));
    agents.stop(of('agents').at(-1)!.agents[1]!.row);
    expect(await again).toMatchObject({ isError: true, text: expect.stringContaining('was stopped by the user') });
  });

  it("stops its turn when the user says: the agent that started it cannot make it go on, the user can; told again, it leaves the list", async () => {
    gate = new Promise(() => {});
    const agents = make();
    const host = agents.host(run(), target);
    const { row } = (await host.start({ agent: worker, message: task('Compare the prices'), max: 3 })) as { row: string };
    await vi.waitFor(() => expect(states()).toEqual(['working']));
    agents.stop(row);
    await vi.waitFor(() => expect(states()).toEqual(['stopped']));
    expect(await host.send(row, { text: 'x', shown: 'x' })).toEqual({ stopped: 'Compare the prices', byUser: true });
    await vi.advanceTimersByTimeAsync(WAITING_GRACE_MS * 2);
    expect(of('agent-notice')).toEqual([]); // the user's own doing
    expect(tabs.closed).toEqual([]); // its tab stays: it may go on
    expect(of('agent-end').at(-1)).toEqual({ type: 'agent-end', row, stopped: true });
    // Written to by the user: it goes on, in a new turn.
    gate = undefined;
    expect(agents.say(row, 'Go on, then')).toBe(true);
    await vi.waitFor(() => expect(states()).toEqual(['done']));
    expect(JSON.stringify(of('agent-session').at(-1)!.history.at(-1))).toContain('Go on, then');
    agents.stop(row);
    expect(states()).toEqual([]);
    expect(agents.active()).toBe(false);
  });

  it('stops those of a conversation when the chat runs another', async () => {
    gate = new Promise(() => {});
    const agents = make();
    await agents.host(run('conv-1'), target).start({ agent: worker, message: task('Compare the prices'), max: 3 });
    await vi.waitFor(() => expect(states()).toEqual(['working']));
    const other = agents.host(run('conv-2'), target);
    expect(states()).toEqual([]);
    expect(await other.rows()).toEqual([]);
  });

  it('tells a chat that takes its session over how they are, and their questions still waiting', async () => {
    script = calling;
    const agents = make();
    await agents.host(run(), target).start({ agent: worker, message: task('Book the room'), max: 3 });
    await vi.waitFor(() => expect(of('more-steps')).toHaveLength(1));
    sent = [];
    agents.resend();
    expect(sent.map((m) => m.type)).toEqual(['agents', 'agent-session', 'more-steps']); // how they are, the session of each, its question
    agents.stopAll();
    sent = [];
    agents.resend();
    expect(sent).toEqual([]);
  });
});

describe('the call that started one', () => {
  it('goes with it to the chat, which shows its run under that call', async () => {
    const host = make().host(run(), target);
    await host.start({ agent: worker, message: task('Compare the prices'), max: 3, callId: 'call-1' });
    expect(of('agents')[0]!.agents[0]).toMatchObject({ callId: 'call-1' });
  });
});
