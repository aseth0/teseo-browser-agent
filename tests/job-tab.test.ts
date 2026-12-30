// The tab a background task works on (background/job-tab): told as its calls use one, for the Agents Panel's
// "Go to its tab".
import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';
import type { LoopOptions } from '../src/core/agent-loop';
import type { Tool, ToolContext } from '../src/core/types';

vi.mock('wxt/browser', () => ({ browser: fakeBrowser(fakeStorage()) }));
const { notingTab } = await import('../src/background/job-tab');
const { execute } = await import('../src/core/tool-exec');
const { ToolRegistry } = await import('../src/core/tool-registry');

const tool = (name: string, source: Tool['source'], more: Partial<Tool> = {}): Tool =>
  ({ name, source, description: '', effect: 'read', inputSchema: { type: 'object', properties: { tabId: { type: 'number' }, url: { type: 'string' } } }, run: async () => ({ type: 'text', text: 'ok' }), ...more }) as Tool;
const named = { tabOf: (args: unknown) => (args as { tabId?: number }).tabId };

// A call of a task whose session is on tab 7, as the background makes it: the tabs it told.
async function told(t: Tool, args: object = {}, refused?: string) {
  const tabs: number[] = [];
  const registry = new ToolRegistry();
  registry.register(t);
  const options = {
    tools: { registry, context: { agentTab: async () => ({ tabId: 30, opened: true }) }, authorize: async () => (refused ? { refused } : {}), tabFor: async () => 7 },
  } as unknown as LoopOptions;
  const o = notingTab(options, (id) => tabs.push(id));
  await execute(o, registry, t.name.replace('.', '__'), args, { ...o.tools.context, signal: new AbortController().signal } as ToolContext);
  return tabs;
}

describe('the tab a background task works on', () => {
  it('is the one a page tool names, else its session\'s', async () => {
    expect(await told(tool('browser.click', 'browser', named), { tabId: 9 })).toEqual([9]);
    expect(await told(tool('browser.click', 'browser', named))).toEqual([7]);
  });
  it('is the one browser.navigate opened for it, not the one its session is on', async () => {
    const navigate = tool('browser.navigate', 'browser', { tabOnceAllowed: true, run: async (_a, ctx) => (await ctx.agentTab!('https://a.example.com/'), { type: 'text', text: 'ok' }) });
    expect(await told(navigate, { url: 'https://a.example.com/' })).toEqual([30]);
  });
  it('is none for a tool that works on no page, or a call refused', async () => {
    expect(await told(tool('web.search', 'web'))).toEqual([]);
    expect(await told(tool('browser.list_tabs', 'browser'))).toEqual([]);
    expect(await told(tool('browser.click', 'browser', named), { tabId: 9 }, 'no')).toEqual([]);
  });
});
