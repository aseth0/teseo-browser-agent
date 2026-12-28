// An agent asked by another (agent.ask): on its own model or its caller's, its answer back to the
// caller with notes for a step limit or a reply cut, and a failure with the whole run as its trace.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { noPhases } from '../src/core/phases';
import type { ChatEvent, LLMProvider } from '../src/core/types';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
// The user's tab 5 is on a shop page; 6 on a browser page.
const userTabs: Record<number, string> = { 5: 'https://shop.example.com/item', 6: 'chrome://settings/' };
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage, { tabs: { get: async (id: number) => ({ id, url: userTabs[id] }), update: async () => undefined } }) }));
const loaded: number[] = [];
vi.mock('../src/page/bridge', async (original) => ({ ...(await original<typeof import('../src/page/bridge')>()), waitForLoad: async (id: number) => void loaded.push(id) }));
let reachable = true;
vi.mock('../src/providers/provider-access', () => ({ reachOrAsk: async () => reachable }));
// The provider each run gets, by the model it runs on.
const used: string[] = [];
const conversations: (string | undefined)[] = []; // each request's conversation id
const offered: string[][] = []; // the tools each request offered
const schemas: string[] = []; // and their parameters, as sent
let script: ChatEvent[] | Error = [];
const queued: ChatEvent[][] = []; // replies before `script`, one per request
vi.mock('../src/providers/registry', () => ({
  createProvider: (cfg: { id: string }): LLMProvider => ({
    listModels: async () => [],
    async *chat(req) {
      used.push(`${cfg.id}/${req.model}`);
      conversations.push(req.conversationId);
      offered.push((req.tools ?? []).map((t) => t.name));
      schemas.push(JSON.stringify((req.tools ?? []).map((t) => t.inputSchema)));
      const next = queued.shift();
      if (next) return yield* next;
      if (script instanceof Error) throw script;
      yield* script;
    },
  }),
}));
// Its own tab: opened in the window of the panel's tab, closed once it is done.
const tabs = { opened: [] as unknown[], closed: [] as number[] };
vi.mock('../src/page/background-tab', () => ({
  LOAD_TIMEOUT_MS: 0,
  createBackgroundTab: async (url: string, options: unknown) => {
    tabs.opened.push({ url, options });
    return 77;
  },
  closeBackgroundTab: async (id: number) => void tabs.closed.push(id),
}));
const { runSubAgent, toolsNote } = await import('../src/background/sub-agent');
const { navigateTool } = await import('../src/tools/browser/write-tools');
const { prepareAgent } = await import('../src/background/run-setup');
const { tabHolds, RUN_TABS } = await import('../src/watches/tab-holds');
const { ToolRegistry } = await import('../src/core/tool-registry');
const { newAgentProfile } = await import('../src/agents/profiles');
type RunScope = import('../src/background/run-setup').RunScope;
const { blacklistGate } = await import('../src/word-blacklist/gate');

const caller = { cfg: { id: 'main', name: 'Main', baseURL: 'https://llm.test/v1', apiKey: '', defaultModel: 'big' }, model: 'big' };
const own = { id: 'own', name: 'Own', baseURL: 'https://other.test/v1', apiKey: '', defaultModel: 'small' };
const settings: { providers: unknown[]; systemPrompt: string; dateTime?: object } = { providers: [caller.cfg, own], systemPrompt: '' };
// What the user is asked, and answers: no (as when nobody answers) unless a test says.
const asks: unknown[] = [];
let reply: (q: unknown) => boolean = () => false;
const questions = { ask: async (q: (id: string) => unknown) => { const asked = q('q1'); asks.push(asked); return reply(asked); } };
const run = (all = new ToolRegistry(), tabId = 5): RunScope => ({
  msg: { type: 'run', history: [], providerId: 'main', model: 'big', tabId, conversationId: 'conv-1' }, conversationId: 'conv-1',
  settings, all, agents: [], allSkills: [], allTemplates: [], allMemory: [], logMode: 'off', listedUrl: undefined,
  inConversation: undefined, askAccess: async () => true, runSubAgent: async () => ({ type: 'text', text: '' }), blacklist: blacklistGate(undefined), phases: noPhases,
  signal: new AbortController().signal, send: () => undefined, questions: questions as never, interact: async () => ({}) as never,
} as unknown as RunScope);
const asked = { ...newAgentProfile(), id: 'mm', name: 'mm' };
const ask = (agent = asked) => runSubAgent(run(), { asked: agent, caller: undefined, task: 'find it', callId: undefined, depth: 2, callerTarget: caller });
const answer = (s: string): ChatEvent[] => [{ type: 'text-delta', text: s }, { type: 'done', stopReason: 'stop' }];

beforeEach(() => {
  storage.reset();
  secrets.data.clear();
  used.length = offered.length = schemas.length = queued.length = 0;
  tabs.opened.length = tabs.closed.length = loaded.length = 0;
  reachable = true;
  asks.length = 0;
  reply = () => false;
});

describe('an agent asked by another', () => {
  it("runs on its own model when it has one, else its caller's, and answers in the caller's block", async () => {
    script = answer('Found it');
    const r1 = await ask();
    expect(used).toEqual(['main/big']);
    expect(r1.type === 'text' && r1.text).toContain('Found it');
    await ask({ ...asked, providerId: 'own', model: 'small' });
    expect(used.at(-1)).toBe('own/small');
  });

  it("makes its requests for the conversation that asked it, on its own model too", async () => {
    script = answer('Found it');
    await ask();
    await ask({ ...asked, providerId: 'own', model: 'small' });
    expect(conversations.slice(-2)).toEqual(['conv-1', 'conv-1']);
  });

  it('says after its answer, outside the untrusted block, how many tool calls it made and how many failed', async () => {
    script = answer('Found it');
    const r = await ask();
    expect(r.type === 'text' && r.text).toMatch(/<\/untrusted_agent_answer>\n\(It made no tool calls\.\)$/);
    const call = (id: string) => ({ type: 'tool_call' as const, id, name: 'x', args: {} });
    const result = (id: string, isError?: boolean) => ({ type: 'tool_result' as const, toolCallId: id, content: '', ...(isError && { isError }) });
    const said = (n: number, failed: number) => toolsNote([
      { role: 'assistant', parts: Array.from({ length: n }, (_, i) => call(`c${i}`)) },
      { role: 'tool', parts: Array.from({ length: n }, (_, i) => result(`c${i}`, i < failed)) },
    ]);
    expect(said(1, 0)).toBe('(It made 1 tool call; 0 failed.)');
    expect(said(3, 2)).toBe('(It made 3 tool calls; 2 failed.)');
  });

  it('gets its task with when it was asked at its end (Settings → About you → Date & time), not shown as the task', async () => {
    script = answer('Found it');
    const r = await ask();
    const task = r.type === 'text' ? r.trace?.messages[0] : undefined;
    const last = task?.parts.at(-1);
    expect(last).toMatchObject({ type: 'text', context: 'tool', source: 'message-time' });
    expect(last?.type === 'text' && last.text).toMatch(/^<message_time>\w+day, \d{1,2} \w+ \d{4}, \d{2}:\d{2} \(.+, UTC[+-]\d{2}:\d{2}\)<\/message_time>$/);
    // All off: the task alone.
    settings.dateTime = { weekday: false, date: false, time: false, zone: false };
    try {
      const off = await ask();
      expect(off.type === 'text' && off.trace?.messages[0]!.parts.map((p) => p.type === 'text' && p.source)).toEqual([undefined]);
    } finally {
      delete settings.dateTime;
    }
  });

  it('says it could not run without access to its provider', async () => {
    reachable = false;
    expect(await ask()).toMatchObject({ isError: true, text: expect.stringContaining('could not run') });
    expect(used).toEqual([]);
  });

  it('fails with what the server said, the run kept as its trace', async () => {
    script = new Error('chat 500: down');
    const r = await ask();
    expect(r).toMatchObject({ isError: true, text: expect.stringContaining('chat 500: down') });
    expect(r.type === 'text' && r.trace?.messages[0]!.role).toBe('user');
  });

  it('says it stopped at its step limit', async () => {
    script = [{ type: 'text-delta', text: 'Looking' }, { type: 'tool-call', id: 'x', name: 'nowhere__tool', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    const r = await ask();
    expect(r.type === 'text' && r.text).toContain('(It stopped at its step limit before finishing.)');
  });

  it('asks the user whether to go on at its step limit, by its name and steps; no: it answers as it is', async () => {
    script = [{ type: 'tool-call', id: 'x', name: 'nowhere__tool', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    await ask();
    expect(asks).toEqual([{ type: 'more-steps', id: 'q1', agent: 'mm', steps: expect.any(Number) }]);
  });

  it('goes on where it was when the user lets it, with as many steps again', async () => {
    script = [{ type: 'tool-call', id: 'x', name: 'nowhere__tool', args: {} }, { type: 'done', stopReason: 'tool_calls' }];
    reply = () => {
      script = answer('Finished');
      return true;
    };
    const r = await ask();
    const steps = (asks[0] as { steps: number }).steps;
    expect(used).toHaveLength(steps + 1);
    expect(r.type === 'text' && r.text).toContain('Finished');
    expect(r.type === 'text' && r.text).not.toContain('step limit');
    // The whole run in its trace: the task, then each step's answer and results, on from where it was.
    expect(r.type === 'text' && r.trace?.messages).toHaveLength(1 + 2 * steps + 1);
  });

  it("works with its browser tools in a background tab of its own, on the user's page loaded again, closed once done", async () => {
    const all = new ToolRegistry();
    const ranOn: (number | undefined)[] = [];
    const tool = (name: string, source: 'browser' | 'webmcp') =>
      all.register({ name, description: '', inputSchema: { type: 'object' }, source, effect: 'read', siteless: true, run: async (_a, ctx) => (ranOn.push(ctx.tabId), { type: 'text', text: 'ok' }) });
    tool('browser.get_page_text', 'browser');
    tool('webmcp.user_page_tool', 'webmcp'); // the user's page's own tool
    const agent = { ...asked, tools: ['browser.get_page_text', 'webmcp.user_page_tool'] };
    queued.push([{ type: 'tool-call', id: 'c1', name: 'browser__get_page_text', args: {} }, { type: 'done', stopReason: 'tool_calls' }]);
    script = answer('Read it');
    const r = await runSubAgent(run(all), { asked: agent, caller: undefined, task: 'read it', callId: undefined, depth: 2, callerTarget: caller });
    expect(r.type === 'text' && r.text).toContain('Read it');
    expect(tabs.opened).toEqual([{ url: 'https://shop.example.com/item', options: { web: undefined, agentTab: 5 } }]);
    expect(loaded).toEqual([77]);
    expect(ranOn).toEqual([77]);
    expect(offered[0]).toContain('browser__get_page_text');
    expect(offered[0]).not.toContain('webmcp__user_page_tool');
    expect(tabs.closed).toEqual([77]);
  });

  it('keeps its tab open when it asks to (keep_tab), out of those a worker that starts again closes; a later false undoes it', async () => {
    await tabHolds.recover();
    const all = new ToolRegistry();
    all.register(navigateTool());
    const scope = { ...run(all), inConversation: { load: async () => ({ 'shop.example.com': 'auto' }), set: async () => undefined } } as unknown as RunScope;
    const go = (keep?: boolean): ChatEvent[] => [{ type: 'tool-call', id: 'n', name: 'browser__navigate', args: { url: 'https://shop.example.com/cart', ...(keep !== undefined && { keep_tab: keep }) } }, { type: 'done', stopReason: 'tool_calls' }];
    const navigates = () => runSubAgent(scope, { asked: { ...asked, tools: ['browser.navigate'] }, caller: undefined, task: 't', callId: undefined, depth: 2, callerTarget: caller });
    const left = () => (storage.session.data[RUN_TABS] as { opened: number[] } | undefined)?.opened;
    script = answer('Done');
    queued.push(go(true), go()); // left out later: as it was
    await navigates();
    expect(schemas[0]).toContain('keep_tab');
    expect(tabs.opened).toHaveLength(1);
    expect(tabs.closed).toEqual([]);
    await vi.waitFor(() => expect(left()).toEqual([]));
    queued.push(go(true), go(false));
    await navigates();
    expect(tabs.closed).toEqual([77]);
    await vi.waitFor(() => expect(left()).toEqual([]));
    queued.push(go());
    await navigates();
    expect(tabs.closed).toEqual([77, 77]);
  });

  it("offers keep_tab only to an agent on a tab of its own: not to the chat's, nor browser.navigate to one without it", () => {
    const all = new ToolRegistry();
    all.register(navigateTool());
    const params = (depth: number, registry = all) => Object.keys((prepareAgent(run(registry), undefined, depth, caller as never).registry.get('browser__navigate')?.inputSchema.properties ?? {}) as object);
    expect(params(1)).toEqual(['url', 'tabId']);
    expect(params(2)).toEqual(['url', 'keep_tab']);
    expect(params(3)).toEqual(['url', 'keep_tab']);
    expect(params(2, new ToolRegistry())).toEqual([]);
  });

  it('a question, a plan or speech opens no tab; picking an element of the page, a browser or a bookmarks tool does', async () => {
    const { opensTab } = await import('../src/background/sub-agent');
    expect(['user.ask', 'user.plan', 'chat.compact'].map((name) => opensTab({ name, source: 'user' }))).toEqual([false, false, false]);
    expect(opensTab({ name: 'speech.say', source: 'speech' })).toBe(false);
    expect(opensTab({ name: 'user.pick_element', source: 'user' })).toBe(true);
    expect(opensTab({ name: 'browser.navigate', source: 'browser' })).toBe(true);
    // Listed with the browser's, but they work on no page: reading on a cut result, the session's references, the tabs there are.
    expect(['tools.read_more', 'session.search', 'session.read', 'session.count', 'browser.list_tabs', 'browser.switch_to_tab'].map((name) => opensTab({ name, source: 'browser' }))).toEqual([false, false, false, false, false, false]);
    expect(['browser.read_page', 'browser.screenshot', 'browser.site_access', 'browser.watch'].map((name) => opensTab({ name, source: 'browser' }))).toEqual([true, true, true, true]);
    expect(opensTab({ name: 'bookmarks.save', source: 'bookmarks' })).toBe(true);
  });

  it('a navigation opens the run\'s tab only once it is allowed; any other page tool, with its call, where the tab starts on a page', async () => {
    const { ownTabOf, tabForOwn } = await import('../src/background/sub-agent');
    const tool = (name: string, more: object = {}) => ({ name, description: '', inputSchema: { type: 'object' as const }, source: 'browser' as const, effect: 'write' as const, run: async () => ({ type: 'text' as const, text: '' }), ...more });
    let opened = 0;
    const tabFor = tabForOwn(ownTabOf(async () => (opened++, 41), () => false));
    const navigate = tool('browser.navigate', { tabOnceAllowed: true });
    // Asked about: no tab yet (denied, none is ever opened).
    expect(await tabFor(navigate)).toBeUndefined();
    expect(opened).toBe(0);
    // Allowed: its tab, opened then; the same one from then on.
    expect(await tabFor(navigate, true)).toBe(41);
    expect(await tabFor(navigate)).toBe(41);
    expect(opened).toBe(1);
    opened = 0;
    expect(await tabForOwn(ownTabOf(async () => (opened++, 42), () => false))(tool('browser.click'))).toBe(42);
    expect(opened).toBe(1);
  });

  it('where its tab would start blank, only a navigation opens it: a read or an action gets no tab, not an empty page', async () => {
    const { ownTabOf, tabForOwn } = await import('../src/background/sub-agent');
    const tool = (name: string, more: object = {}) => ({ name, description: '', inputSchema: { type: 'object' as const }, source: 'browser' as const, effect: 'read' as const, run: async () => ({ type: 'text' as const, text: '' }), ...more });
    let opened = 0;
    const tabFor = tabForOwn(ownTabOf(async () => (opened++, 43), () => true));
    expect(await tabFor(tool('browser.get_page_text'))).toBeUndefined();
    expect(await tabFor(tool('browser.click'))).toBeUndefined();
    expect(opened).toBe(0);
    // Once it went somewhere, they work on that tab.
    expect(await tabFor(tool('browser.navigate', { tabOnceAllowed: true }), true)).toBe(43);
    expect(await tabFor(tool('browser.get_page_text'))).toBe(43);
    expect(opened).toBe(1);
  });

  it('opens no tab without browser tools, nor with them until a call needs it; starts blank where the user is not on a web page; closes its tab when it fails', async () => {
    script = answer('Done');
    await ask();
    expect(tabs.opened).toEqual([]);
    const all = new ToolRegistry();
    all.register({ name: 'browser.get_page_text', description: '', inputSchema: { type: 'object' }, source: 'browser', effect: 'read', siteless: true, run: async () => ({ type: 'text', text: '' }) });
    all.register({ name: 'browser.go', description: '', inputSchema: { type: 'object' }, source: 'browser', effect: 'read', siteless: true, tabOnceAllowed: true, run: async () => ({ type: 'text', text: '' }) });
    const ranOn: (number | undefined)[] = [];
    all.register({ name: 'notes.read', description: '', inputSchema: { type: 'object' }, source: 'mcp', effect: 'read', siteless: true, run: async (_a, ctx) => (ranOn.push(ctx.tabId), { type: 'text', text: '' }) });
    const agent = { ...asked, tools: ['browser.get_page_text', 'browser.go', 'notes.read'] };
    const given = { asked: agent, caller: undefined, task: 't', callId: undefined, depth: 2, callerTarget: caller };
    // It answers, calling only a tool that works on no page: no tab.
    queued.push([{ type: 'tool-call', id: 'c1', name: 'notes__read', args: {} }, { type: 'done', stopReason: 'tool_calls' }]);
    script = answer('Done');
    await runSubAgent(run(all, 6), given);
    expect(tabs.opened).toEqual([]);
    expect(ranOn).toEqual([undefined]);
    expect(tabs.closed).toEqual([]);
    // The user is not on a web page, so its tab would start blank: a read opens none.
    queued.push([{ type: 'tool-call', id: 'c2', name: 'browser__get_page_text', args: {} }, { type: 'done', stopReason: 'tool_calls' }]);
    script = answer('Done');
    await runSubAgent(run(all, 6), given);
    expect(tabs.opened).toEqual([]);
    // Going somewhere opens it; the server then fails.
    queued.push([{ type: 'tool-call', id: 'c3', name: 'browser__go', args: {} }, { type: 'done', stopReason: 'tool_calls' }]);
    script = new Error('chat 500: down');
    await runSubAgent(run(all, 6), given);
    expect(tabs.opened).toEqual([{ url: 'about:blank', options: { web: undefined, agentTab: 6 } }]); // not a web page: blank
    expect(tabs.closed).toEqual([77]);
  });

  it('gives its tools the result limit of the window of the model it runs on; the limit set where the window is a guess', async () => {
    const all = new ToolRegistry();
    const limits: (number | undefined)[] = [];
    all.register({ name: 'notes.read', description: '', inputSchema: { type: 'object' }, source: 'mcp', effect: 'read', siteless: true, run: async (_a, ctx) => (limits.push(ctx.resultMax), { type: 'text', text: '' }) });
    const agent = { ...asked, tools: ['notes.read'] };
    for (const callerTarget of [{ ...caller, window: 200_000, windowSource: 'server' as const }, { ...caller, window: 72_000, windowSource: 'default' as const }, caller]) {
      queued.push([{ type: 'tool-call', id: `w${limits.length}`, name: 'notes__read', args: {} }, { type: 'done', stopReason: 'tool_calls' }]);
      script = answer('Done');
      await runSubAgent(run(all, 6), { asked: agent, caller: undefined, task: 't', callId: undefined, depth: 2, callerTarget });
    }
    expect(limits).toEqual([80_000, 8_000, 8_000]);
  });

  it('says its reply was cut when it kept repeating itself', async () => {
    script = [{ type: 'text-delta', text: 'Sure: ' }, ...Array.from({ length: 300 }, (): ChatEvent => ({ type: 'text-delta', text: '^*' })), { type: 'done', stopReason: 'length' }];
    const r = await ask();
    expect(r.type === 'text' && r.text).toContain('(Its reply was cut: it kept repeating "^*".)');
  });
});
