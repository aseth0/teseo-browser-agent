// A page widget action's tool runs through the same core as the chat's calls (core/tool-call): its
// arguments checked and read as the tool's schema declares them before anything runs, then the policy,
// then the run, logged.
import { describe, expect, it, vi } from 'vitest';
import type { Tool, ToolCallLog, ToolResult } from '../src/core/types';
import { newAction, type WidgetAction } from '../src/widget/actions';
import { ToolRegistry } from '../src/core/tool-registry';
import { runAgentLoop } from '../src/core/agent-loop';
import type { Message } from '../src/core/types';
import { TOOL_SETTINGS, collect, loop, scripted } from './helpers';

vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
// The shared core, watched: both callers must go through it.
vi.mock('../src/core/tool-call', async (original) => {
  const real = await original<typeof import('../src/core/tool-call')>();
  return { ...real, runToolCall: vi.fn((...a: Parameters<typeof real.runToolCall>) => real.runToolCall(...a)) };
});
const { runToolCall } = await import('../src/core/tool-call');
const { runWidgetAction } = await import('../src/widget/run');

const ctx = { settings: TOOL_SETTINGS, tabId: 7, signal: new AbortController().signal };
const schema = {
  type: 'object',
  properties: { query: { type: 'string' }, limit: { type: 'number' }, tags: { type: 'array', items: { type: 'string' } }, order: { type: 'string', enum: ['asc', 'desc'] }, exact: { type: 'boolean' } },
  required: ['query'],
};
const searchTool = (): Tool & { run: ReturnType<typeof vi.fn> } => ({
  name: 'wiki.search', description: '', inputSchema: schema, source: 'custom', effect: 'read',
  run: vi.fn(async (): Promise<ToolResult> => ({ type: 'text', text: '"found"' })),
});
const action = (args: Record<string, string>, change: Partial<WidgetAction> = {}): WidgetAction => ({ ...newAction(), id: 'a', name: 'Search', tool: 'wiki.search', args, ...change });

describe("a page widget action's arguments", () => {
  it('that do not fit the tool are refused before it runs, with a concrete error, and logged as such', async () => {
    const t = searchTool();
    const log = vi.fn<(c: ToolCallLog) => void>();
    const reply = await runWidgetAction(action({ query: '{input}', limit: 'many' }), 'x', [t], ctx, { tabUrl: async () => undefined, log });
    expect(reply).toEqual({ error: 'The arguments do not fit "wiki.search" (limit: expected number, got string "many"), so it did not run.' });
    expect(t.run).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ tool: 'wiki.search', refused: 'invalid limit' }));
  });

  it('missing a required one are refused before it runs', async () => {
    const t = searchTool();
    const reply = await runWidgetAction(action({ limit: '3' }), 'x', [t], ctx);
    expect(reply).toMatchObject({ error: expect.stringContaining('query: required, left out') });
    expect(t.run).not.toHaveBeenCalled();
  });

  it('a value from the page arrives as text: read as the schema declares it, as in the chat', async () => {
    const t = searchTool();
    const reads = { n: '5', tags: '["a", "b"]', order: 'DESC', exact: 'true' };
    const a = action({ query: '{input}', limit: '{n}', tags: '{tags}', order: '{order}', exact: '{exact}' }, { reads: { n: '{{meta:n}}', tags: '{{meta:t}}', order: '{{meta:o}}', exact: '{{meta:e}}' } });
    expect(await runWidgetAction(a, { input: 'platypus', reads }, [t], ctx)).toEqual({ outputs: [{ label: 'Result', lines: [{ text: 'found' }] }] });
    expect(t.run).toHaveBeenCalledWith({ query: 'platypus', limit: 5, tags: ['a', 'b'], order: 'desc', exact: true }, expect.anything());
  });

  it("a step's tool arguments are checked and read the same way", async () => {
    const t = searchTool();
    const steps: WidgetAction['steps'] = [{ name: 'page', read: '{{meta:n}}' }, { name: 'found', tool: 'wiki.search', args: { query: 'x', tags: '{page}' } }];
    expect(await runWidgetAction(action({}, { tool: '', steps, outputs: [{ label: 'Result', from: 'found' }] }), { input: '', reads: { page: 'solo' } }, [t], ctx)).not.toHaveProperty('error');
    expect(t.run).toHaveBeenCalledWith({ query: 'x', tags: ['solo'] }, expect.anything());
    const bad: WidgetAction['steps'] = [{ name: 'found', tool: 'wiki.search', args: { query: 'x', limit: 'lots' } }];
    expect(await runWidgetAction(action({}, { tool: '', steps: bad, outputs: [{ label: 'Result', from: 'found' }] }), '', [t], ctx)).toMatchObject({ error: expect.stringContaining('limit: expected number') });
    expect(t.run).toHaveBeenCalledTimes(1);
  });
});

describe('one way to run a tool', () => {
  it('the chat and the widget both go through the shared core, and refuse the same arguments alike', async () => {
    vi.mocked(runToolCall).mockClear();
    // The widget's.
    const t = searchTool();
    const widgetLog = vi.fn<(c: ToolCallLog) => void>();
    await runWidgetAction(action({ query: '{input}', limit: 'many' }), 'x', [t], ctx, { tabUrl: async () => undefined, log: widgetLog });
    // The chat's.
    const tools = new ToolRegistry();
    tools.register(t);
    const chatLog = vi.fn<(c: ToolCallLog) => void>();
    const provider = scripted([[{ type: 'tool-call', id: 'c', name: 'wiki__search', args: { query: 'x', limit: 'many' } }, { type: 'done', stopReason: 't' }]]);
    const user: Message[] = [{ role: 'user', parts: [{ type: 'text', text: 'search' }] }];
    await collect(runAgentLoop(user, loop(provider, tools, { hooks: { log: chatLog } }), new AbortController().signal));
    expect(vi.mocked(runToolCall).mock.calls.map(([tool]) => tool.name)).toEqual(['wiki.search', 'wiki.search']);
    expect(t.run).not.toHaveBeenCalled();
    const refusal = (log: typeof chatLog) => log.mock.calls.map(([c]) => c.refused);
    expect(refusal(widgetLog)).toEqual(['invalid limit']);
    expect(refusal(chatLog)).toEqual(['invalid limit']);
  });
});
