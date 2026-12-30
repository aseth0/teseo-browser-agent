// @vitest-environment jsdom
// The box that starts a session with its first message (manager/StartBox): on the Agents Panel's Home and on
// a project's page.
import { act, createElement as h, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSecretDb, fakeStorage } from './fakes/browser';
import { buttonNamed, pageBrowser, pageGlobals, settle } from './fakes/panel';
import type { AgentProfile } from '../src/agents/profiles';
import type { Session } from '../src/manager/sessions';
import type { Project } from '../src/projects/store';
import type { Room } from '../src/rooms/store';
import type { Settings } from '../src/storage/settings';

pageGlobals();
const secrets = fakeSecretDb();
const fake = pageBrowser(fakeStorage());
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fake.browser }));
vi.mock('../src/providers/provider-access', () => ({ unreachable: async () => undefined }));
const micOff = vi.fn();
vi.mock('../src/voice/mic', async (original) => ({ ...(await original<object>()), openMic: async () => ({ getTracks: () => [{ stop: micOff }] }) }));
vi.mock('../src/voice/recorder', () => ({
  chunkRecorder: () => {
    const r = { start: () => undefined, stop: () => r.onchunk(new Blob(['chunk'])), onchunk: (_b: Blob) => undefined };
    return r;
  },
  levelMeter: () => ({ peak: () => 0.5, level: () => 0.2, measured: () => true, close: () => undefined }),
}));
const transcribing: { done: (text: string) => void; options: { conversationId?: string } }[] = [];
vi.mock('../src/voice/transcribe', async (original) => ({
  ...(await original<object>()),
  transcribe: (_p: unknown, _audio: unknown, options: { conversationId?: string }) => new Promise<string>((done) => transcribing.push({ done, options })),
}));
const tool = (name: string) => ({ name, description: `Does ${name}`, inputSchema: {}, effect: 'read', source: 'browser' });
let all = false; // the catalog has the agents' tools and a server's too
fake.sendMessage.mockImplementation(async (msg) => ((msg as { type: string }).type === LIST_TOOLS ? { tools: [tool('browser.click'), tool('web.search'), tool('agent.ask'), tool('agent.start'), { ...tool('mcp.notes.find'), source: 'mcp', group: 'mcp:notes' }].slice(0, all ? 5 : 2) } : undefined));
const { LIST_TOOLS } = await import('../src/core/protocol');
const { DEFAULT_AGENT_ID } = await import('../src/agents/builtins');
const { agentStore, newAgentProfile } = await import('../src/agents/profiles');
const { Overview } = await import('../src/entrypoints/manager/Overview');
const { SettingsContext } = await import('../src/ui/settings-context');
const { StartBox } = await import('../src/entrypoints/manager/StartBox');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const research: AgentProfile = { ...newAgentProfile(), id: 'research', name: 'Research Bot', enabled: true, canBeAsked: true, tools: ['web.search'] };
const agents: AgentProfile[] = [{ ...newAgentProfile(), id: DEFAULT_AGENT_ID, name: 'Browser' }, research];
const settings = { defaultCanAsk: true, providers: [{ id: 'local', name: 'Local', baseURL: 'http://llm.test/v1', defaultModel: 'small', models: ['small', 'large'], thinkingParam: 'reasoning_effort' }] } as unknown as Settings;
let changed: Settings; // as the box left them
const update = (change: Partial<Settings> | ((s: Settings) => Settings)) => void (changed = typeof change === 'function' ? change(settings) : { ...settings, ...change });
const from = { agents, profiles: [research] };
const project = (id: string, name: string, agentId?: string): Project => ({ id, name, mark: name[0]!, color: '#22c55e', keepCount: 10, createdAt: 1, ...(agentId && { agentId }) });
const room = { id: 'r1', name: 'Team offsite', mark: 'T', color: '#22c55e', members: ['research'], createdAt: 1 } as unknown as Room;

const inSettings = (el: ReturnType<typeof h>) => h(SettingsContext.Provider, { value: { settings, update, save: async (c) => update(c) } }, el);
async function render(el: ReturnType<typeof h>) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(inSettings(el)));
  await settle();
}
const box = () => host.querySelector('textarea')!;
const pick = (name: string) => host.querySelector<HTMLSelectElement>(`select[aria-label="${name}"]`)!;
const options = () => [...host.querySelectorAll('[role="option"]')].map((o) => o.querySelector('strong')?.textContent);
const send = () => buttonNamed(host, 'Send') as HTMLButtonElement;
const click = (el: Element) => act(async () => void (el as HTMLElement).click());
const set = (el: HTMLTextAreaElement | HTMLSelectElement | HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
const enter = async (more: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...more });
  await act(async () => void box().dispatchEvent(e));
  return e;
};

describe('the start box', () => {
  const show = async (props: Partial<ComponentProps<typeof StartBox>> = {}) => {
    const onStart = vi.fn();
    await render(h(StartBox, { label: 'Start a session', placeholder: 'Write', ...from, agentId: DEFAULT_AGENT_ID, onStart, ...props }));
    return onStart;
  };
  it('Enter sends the text, trimmed, with the agent it starts with, and empties the box', async () => {
    const onStart = await show();
    await set(box(), '  Compare the prices \n');
    await enter();
    expect(onStart.mock.calls).toEqual([['Compare the prices', { agentId: DEFAULT_AGENT_ID }]]);
    expect(box().value).toBe('');
  });
  it('the button sends, with the agent picked', async () => {
    const onStart = await show();
    await set(host.querySelector('select')!, 'research');
    await set(box(), 'Go');
    await act(async () => send().click());
    expect(onStart.mock.calls).toEqual([['Go', { agentId: 'research' }]]);
  });
  it('Shift+Enter is left to the box, as a new line', async () => {
    const onStart = await show();
    await set(box(), 'One');
    expect((await enter({ shiftKey: true })).defaultPrevented).toBe(false);
    expect(onStart).not.toHaveBeenCalled();
  });
  it('an Enter that ends a composition does not send', async () => {
    const onStart = await show();
    await set(box(), 'One');
    await enter({ isComposing: true });
    expect(onStart).not.toHaveBeenCalled();
  });
  it('blank text does not send', async () => {
    const onStart = await show();
    await set(box(), '  \n ');
    expect(send().disabled).toBe(true);
    expect((await enter()).defaultPrevented).toBe(true); // nor adds a line
    expect(onStart).not.toHaveBeenCalled();
  });
  it('starts with the default agent when the one picked is gone', async () => {
    const onStart = await show();
    await set(host.querySelector('select')!, 'research');
    await act(async () => root.render(inSettings(h(StartBox, { label: 'Start a session', placeholder: 'Write', ...from, agents: agents.slice(0, 1), agentId: DEFAULT_AGENT_ID, onStart }))));
    await set(box(), 'Go');
    await enter();
    expect(onStart).toHaveBeenCalledWith('Go', { agentId: DEFAULT_AGENT_ID });
  });
  it('$ suggests the tools of the agent picked; Enter completes the one marked, and does not send', async () => {
    const onStart = await show();
    await set(box(), '$');
    expect(options()).toEqual(['browser.click', 'web.search']);
    await enter();
    expect(onStart).not.toHaveBeenCalled();
    expect(box().value.trim()).toBe('$browser.click');
    await set(pick('Its agent'), 'research');
    await set(box(), '$');
    expect(options()).toEqual(['web.search']);
  });
  it('starts with the model picked, until another agent is; the filter\'s Enter picks and does not send', async () => {
    const onStart = await show();
    await set(box(), 'Go');
    await click(buttonNamed(host, 'Model: small · Local')!);
    const filter = host.querySelector<HTMLInputElement>('.model-list input')!;
    await set(filter, 'large');
    await act(async () => void filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    expect(onStart).not.toHaveBeenCalled();
    expect(buttonNamed(host, 'Model: large · Local')!.textContent).toContain('large');
    expect(changed.activeModel).toBeUndefined(); // the side panel's stays
    await click(send());
    expect(onStart).toHaveBeenLastCalledWith('Go', { agentId: DEFAULT_AGENT_ID, model: { providerId: 'local', model: 'large' } });
    await set(pick('Its agent'), 'research');
    await set(box(), 'Go');
    await click(send());
    expect(onStart).toHaveBeenLastCalledWith('Go', { agentId: 'research' });
  });
  it('sets how much the model thinks, for that model, as the chat does', async () => {
    await show();
    await click(buttonNamed(host, 'Thinking: Default (small)')!);
    await click([...host.querySelectorAll('[role="menuitemradio"]')].find((o) => o.textContent === 'High')!);
    expect(changed.thinking).toEqual({ 'local|small': 'high' });
  });
  describe('its tools and MCP servers', () => {
    const TOOLS = 'Tools offered to the model';
    const MCP = 'MCP · notes: tools offered to the model';
    const servers = { mcpServers: [{ name: 'notes', url: 'http://notes.test/mcp', enabled: true }] } as unknown as Partial<Settings>;
    const checked = () => Object.fromEntries([...host.querySelectorAll<HTMLElement>('.tool-row')].map((e) => [e.querySelector('.tool-name')!.textContent, e.querySelector('input')!.checked]));
    // A menu opened, its groups too.
    const openMenu = async (name: string) => {
      await click(buttonNamed(host, name)!);
      for (const g of host.querySelectorAll('.tools-group-toggle[aria-expanded="false"]')) await click(g);
    };
    const toggle = (name: string) => click([...host.querySelectorAll('.tool-row')].find((e) => e.querySelector('.tool-name')!.textContent === name)!.querySelector('input')!);
    beforeEach(async () => {
      all = true;
      Object.assign(settings, servers, { disabledTools: ['web.search'] });
      await agentStore.save(research);
    });
    afterEach(() => {
      all = false;
      delete settings.mcpServers;
      delete settings.disabledTools;
    });
    it('with Browser: the settings\' own, those its session in the Agents Panel is offered', async () => {
      await show();
      await openMenu(TOOLS);
      expect(checked()).toEqual({ 'browser.click': true, 'web.search': false, 'agent.start': true }); // not agent.ask: it starts them in rows
      await toggle('browser.click');
      expect(changed.disabledTools).toEqual(['browser.click', 'web.search']);
    });
    it('with an agent: its own, saved to it and not to the settings', async () => {
      const update = vi.spyOn(agentStore, 'update');
      await show();
      await set(pick('Its agent'), 'research');
      changed = settings;
      await openMenu(TOOLS);
      expect(checked()).toMatchObject({ 'browser.click': false, 'web.search': true });
      await toggle('browser.click');
      await settle();
      expect(update).toHaveBeenCalledWith('research', expect.any(Function));
      expect((await agentStore.load()).find((a) => a.id === 'research')!.tools).toEqual(expect.arrayContaining(['browser.click', 'web.search']));
      expect(changed).toBe(settings);
      update.mockRestore();
    });
    it("a server's tools have their own button", async () => {
      await show();
      await openMenu(MCP);
      expect(checked()).toEqual({ 'mcp.notes.find': true });
      await toggle('mcp.notes.find');
      expect(changed.disabledTools).toEqual(['mcp.notes.find', 'web.search']);
    });
  });
  it('has the text, the mic and Send in the box, and what it goes with under it', async () => {
    await show();
    const inBox = host.querySelector('.start-box')!;
    expect(inBox.contains(box()) && inBox.contains(send()) && inBox.contains(buttonNamed(host, 'Dictate')!)).toBe(true);
    expect(inBox.querySelector('select, .popover')).toBeNull();
    expect(inBox.compareDocumentPosition(pick('Its agent')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('dictates into the text; sent meanwhile, it goes once the last words are in', async () => {
    Object.assign(settings, { voice: { providerId: 'local', model: 'whisper-1' } });
    const onStart = await show();
    await set(box(), 'Compare');
    await click(buttonNamed(host, 'Dictate')!);
    await settle();
    expect(host.querySelector('.start-box.dictation-recording .dictation-strip')).not.toBeNull();
    await click(send());
    expect(onStart).not.toHaveBeenCalled();
    expect(micOff).toHaveBeenCalled();
    expect(transcribing.at(-1)!.options.conversationId).toBeUndefined(); // there is none yet
    await act(async () => transcribing.at(-1)!.done('the prices'));
    await settle();
    expect(onStart).toHaveBeenCalledWith('Compare the prices', { agentId: DEFAULT_AGENT_ID });
    delete settings.voice;
  });
  it('says so when no audio model is chosen', async () => {
    await show();
    await click(buttonNamed(host, 'Dictate')!);
    await settle();
    expect(host.querySelector('[role="status"]')!.textContent).toContain('Settings → Voice');
  });
  it('@ suggests the agents the one picked may ask', async () => {
    await show();
    await set(box(), '@');
    expect(options()).toEqual(['Research Bot']);
  });
});

describe('Home', () => {
  const show = async (sessions: Session[]) => {
    const onStart = vi.fn();
    await render(h(Overview, { sessions, now: 3, ...from, projects: [project('p1', 'Docs', 'research'), project('p2', 'Billing')], onStart, cards: {}, onAnswer: () => {}, rooms: [room], boards: {}, onRoom: () => {}, onOpen: () => {} }));
    return onStart;
  };
  const working: Session = { id: 's1', title: 'Plan the trip', agent: 'Browser', state: 'working', pinned: false, at: 2, children: [], watches: [], scripts: [] };
  it('has the box under At work, starting with Browser', async () => {
    const onStart = await show([]);
    expect([...host.querySelectorAll('h2')].map((e) => e.textContent)).toEqual(['At workNothing at work', "What's next?"]);
    expect(box().placeholder).toBe('Describe a task or ask a question');
    await set(box(), 'Hello');
    await enter();
    expect(onStart).toHaveBeenCalledWith('Hello', { agentId: DEFAULT_AGENT_ID });
  });
  it('keeps the cards of the sessions at work over the box', async () => {
    await show([working]);
    const card = host.querySelector('.overview-card')!;
    expect(card.textContent).toContain('Plan the trip');
    expect(card.compareDocumentPosition(box()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('has no button for the mentions: they are typed', async () => {
    await show([]);
    expect([...host.querySelectorAll('.home-start button')].map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Dictate', 'Send', 'Tools offered to the model', 'Thinking: Default (small)', 'Model: small · Local']);
  });
  it('starts in the project chosen, with its agent unless another was picked', async () => {
    const onStart = await show([]);
    expect([...pick('Where it goes').options].map((o) => o.textContent)).toEqual(['No project', 'Docs', 'Billing', 'Team offsite']);
    await set(pick('Where it goes'), 'project:p1');
    expect(pick('Its agent').value).toBe('research');
    await set(pick('Where it goes'), 'project:p2');
    expect(pick('Its agent').value).toBe(DEFAULT_AGENT_ID);
    await set(pick('Its agent'), 'research');
    await set(box(), 'Go');
    await enter();
    expect(onStart).toHaveBeenCalledWith('Go', { agentId: 'research', projectId: 'p2' });
  });
  it("writes to the room chosen, @ offering its agents, named there as the room names them", async () => {
    const onStart = await show([]);
    await set(pick('Where it goes'), 'room:r1');
    expect(pick('Its agent')).toBeNull(); // the room picks who answers
    expect(host.querySelector('.popover')).toBeNull(); // each with its own model
    await set(box(), '$');
    expect(options()).toEqual([]);
    await set(box(), '@');
    expect(options()).toEqual(['Research Bot']);
    await enter();
    await set(box(), `${box().value}find a venue`);
    await enter();
    expect(onStart).toHaveBeenCalledWith('@Research Bot find a venue', { agentId: DEFAULT_AGENT_ID, roomId: 'r1' });
  });
});
