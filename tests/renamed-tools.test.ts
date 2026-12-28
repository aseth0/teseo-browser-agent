// The agents' tools under their names of now (core/renamed-tools): what earlier builds saved by the old
// ones (agents.ask, panel.start, panel.wait, panel.send) is read as the new ones.
import { describe, expect, it, vi } from 'vitest';
import type { Message, Tool } from '../src/core/types';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { currentCalls, currentTexts, currentToolName, currentToolNames, RENAMED_TOOLS } = await import('../src/core/renamed-tools');
const { normalize } = await import('../src/storage/settings-migrate');
const { ToolRegistry, toWireName } = await import('../src/core/tool-registry');
const { TEXT_DEFS } = await import('../src/core/model-texts');
const { ASK_TOOL } = await import('../src/agents/ask');
const { PANEL_TOOLS, panelTools } = await import('../src/agents/panel');
const { CORE_TOOLS } = await import('../src/tools/load-names');
const { conversationKey, loadConversation, loadConversations } = await import('../src/history/store');
const { agentStore, newAgentProfile } = await import('../src/agents/profiles');

describe('the names', () => {
  it('every agent tool starts with agent., and goes in full when tools are listed by name', () => {
    expect([ASK_TOOL, ...PANEL_TOOLS]).toEqual(['agent.ask', 'agent.start', 'agent.wait', 'agent.send']);
    expect(panelTools().map((t) => toWireName(t.name))).toEqual(['agent__start', 'agent__wait', 'agent__send']);
    for (const name of [ASK_TOOL, ...PANEL_TOOLS]) expect(CORE_TOOLS).toContain(name);
    expect(Object.values(RENAMED_TOOLS).filter((n) => n.startsWith('agent.')).sort()).toEqual([ASK_TOOL, ...PANEL_TOOLS].sort());
  });
  it('browser.switch_tab is browser.switch_to_tab, dotted or as sent; its old note is not kept', () => {
    expect(['browser.switch_tab', 'browser__switch_tab'].map(currentToolName)).toEqual(['browser.switch_to_tab', 'browser__switch_to_tab']);
    expect(RENAMED_TOOLS['browser.switch_tab']).toBe('browser.switch_to_tab');
  });
  it('an old one, dotted or as sent, is the new one; any other is itself', () => {
    expect(['agents.ask', 'panel.start', 'panel.wait', 'panel.send'].map(currentToolName)).toEqual(['agent.ask', 'agent.start', 'agent.wait', 'agent.send']);
    expect(['agents__ask', 'panel__start', 'panel__wait', 'panel__send'].map(currentToolName)).toEqual(['agent__ask', 'agent__start', 'agent__wait', 'agent__send']);
    expect(['agents.catalog', 'browser.click', 'agent.ask'].map(currentToolName)).toEqual(['agents.catalog', 'browser.click', 'agent.ask']);
  });
  it('a list keeps its order, without the same tool twice; untouched when nothing is old', () => {
    expect(currentToolNames(['browser.click', 'agents.ask', 'agent.ask', 'panel.wait'])).toEqual(['browser.click', 'agent.ask', 'agent.wait']);
    const same = ['browser.click', 'agents.catalog'];
    expect(currentToolNames(same)).toBe(same);
    expect(currentToolNames(undefined)).toBeUndefined();
  });
  it('no fixed text names a tool the old way, nor is kept under an old id', () => {
    for (const [id, def] of Object.entries(TEXT_DEFS) as [string, import('../src/core/model-texts').TextDef][]) {
      expect(id).not.toMatch(/^panel\.|\.panel_/);
      expect(`${def.text} ${def.when ?? ''} ${def.note ?? ''} ${def.tool ?? ''}`).not.toMatch(/agents(\.|__)ask|panel(\.|__)(start|wait|send)/);
    }
    for (const t of panelTools()) expect(t.description).not.toMatch(/panel__|agents__ask/);
  });
});

describe('the settings', () => {
  it('the tools switched off or hidden, under their names of now', () => {
    const s = normalize({ providers: [], systemPrompt: 'p', disabledTools: ['agents.ask', 'browser.find'], chatView: { textSize: 110, hiddenTools: ['panel.wait', 'panel.send'] } });
    expect(s.disabledTools).toEqual(['agent.ask', 'browser.find']);
    expect(s.chatView).toEqual({ textSize: 110, hiddenTools: ['agent.wait', 'agent.send'] });
  });
  it('an edited description and edited texts, under the ids of now and naming the tools as they are', () => {
    const s = normalize({
      providers: [],
      systemPrompt: 'p',
      promptTexts: {
        'tool:agents.ask': 'Ask another agent.',
        'tool:panel.start': 'Start one, then call panel__wait.',
        'result.panel_started': 'Started {agent} in {row}: panel__wait gets its answer.',
        'error.panel_closed': 'Panel closed.',
        'error.panel_stopped': 'Row {row} stopped.',
        'panel.task': '{caller} started you: {task}',
        'agent.mention': 'Ask {agent_names} with agents__ask.',
        'brief.answer': 'End with Did.',
      },
    });
    expect(s.promptTexts).toEqual({
      'tool:agent.ask': 'Ask another agent.',
      'tool:agent.start': 'Start one, then call agent__wait.',
      'result.agent_started': 'Started {agent} in {row}: agent__wait gets its answer.',
      'error.agent_panel_closed': 'Panel closed.',
      'error.agent_row_stopped': 'Row {row} stopped.',
      'agent.start_task': '{caller} started you: {task}',
      'agent.mention': 'Ask {agent_names} with agent__ask.',
      'brief.answer': 'End with Did.',
    });
    for (const id of Object.keys(s.promptTexts!)) if (!id.startsWith('tool:')) expect(TEXT_DEFS).toHaveProperty([id]);
  });
  it('an edit made since, under the new id, wins; the notice that carried the answer is not kept', () => {
    expect(currentTexts({ 'tool:panel.wait': 'old', 'tool:agent.wait': 'new', 'panel.answered': 'The agent {agent} answered:', 'panel.waiting': '{agent} waits' })).toEqual({
      'tool:agent.wait': 'new',
      'agent.waiting': '{agent} waits',
    });
  });
  it('settings with nothing old are left as they are, and reading them twice changes nothing more', () => {
    const texts = { 'tool:agent.ask': 'Ask.', 'brief.answer': 'End.' };
    expect(currentTexts(texts)).toBe(texts);
    const once = normalize({ providers: [], systemPrompt: 'p', disabledTools: ['panel.start'], promptTexts: { 'tool:panel.start': 'x' } });
    const twice = normalize(once);
    expect(twice.disabledTools).toBe(once.disabledTools);
    expect(twice.promptTexts).toBe(once.promptTexts);
  });
});

describe('an agent', () => {
  it('keeps the agent tools it was given, by their names of now', async () => {
    await agentStore.saveMany([{ ...newAgentProfile(), id: 'old', name: 'old', tools: ['browser.find', 'agents.ask', 'panel.start'] }]);
    expect((await agentStore.load()).find((a) => a.id === 'old')!.tools).toEqual(['browser.find', 'agent.ask', 'agent.start']);
  });
});

describe('a saved conversation', () => {
  const old: Message[] = [
    { role: 'user', parts: [{ type: 'text', text: 'compare' }] },
    { role: 'assistant', parts: [{ type: 'tool_call', id: '1', name: 'agents__ask', args: { agent: 'reader', task: 't' } }, { type: 'tool_call', id: '2', name: 'browser__click', args: {} }] },
    {
      role: 'tool',
      parts: [{ type: 'tool_result', toolCallId: '1', content: 'ok', trace: { agent: 'reader', messages: [{ role: 'assistant', parts: [{ type: 'tool_call', id: 'i', name: 'panel__start', args: {} }] }] } }],
    },
  ];
  it('its calls go under the names of now, also inside what another agent did; the rest as it was', () => {
    const now = currentCalls(old);
    expect(now[0]).toBe(old[0]);
    expect(now[1]!.parts).toEqual([{ type: 'tool_call', id: '1', name: 'agent__ask', args: { agent: 'reader', task: 't' } }, old[1]!.parts[1]]);
    expect(now[2]!.parts[0]).toMatchObject({ content: 'ok', trace: { agent: 'reader', messages: [{ parts: [{ name: 'agent__start' }] }] } });
    expect(currentCalls(now)).toBe(now);
  });
  it('is read so from the history, one or several', async () => {
    await storage.local.set({ [conversationKey('c1')]: { id: 'c1', title: 'T', createdAt: 0, updatedAt: 0, history: old } });
    expect((await loadConversation('c1'))!.history[1]!.parts[0]).toMatchObject({ name: 'agent__ask' });
    expect((await loadConversations(['c1']))[0]!.history[1]!.parts[0]).toMatchObject({ name: 'agent__ask' });
  });
});

describe('a call the model still writes the old way', () => {
  it('runs the tool of now', () => {
    const tool = { name: 'agent.wait', description: 'd', inputSchema: { type: 'object' }, source: 'agent', effect: 'read', run: async () => ({ type: 'text', text: '' }) } as Tool;
    const registry = new ToolRegistry().with([tool]);
    expect(registry.get('panel__wait')).toBe(tool);
    expect(registry.get('agent__wait')).toBe(tool);
    expect(registry.get('agents__ask')).toBeUndefined(); // not offered: still not there
  });
});
