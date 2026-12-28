// @vitest-environment jsdom
// What an agent did, behind the icons of its message in a room's channel (entrypoints/manager/RoomChips, RoomChips, RoomSteps): live while
// it works, of its saved conversation once its chat is gone.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';
import { pageGlobals, settle } from './fakes/panel';
import type { AgentProfile } from '../src/agents/profiles';
import type { Message } from '../src/core/types';
import type { ChatView } from '../src/storage/settings-types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
pageGlobals();
const storage = fakeStorage();
const loadConversation = vi.fn();
vi.mock('../src/storage/secret-db', () => fakeSecretDb());
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
vi.mock('../src/history/store', async (original) => ({ ...(await original<object>()), loadConversation: (id: string) => loadConversation(id) as unknown }));

const { RoomChannel } = await import('../src/entrypoints/manager/RoomChannel');
const { createRuns } = await import('../src/manager/runs');
const { EMPTY_BOARD } = await import('../src/rooms/board');
const { ChatViewContext } = await import('../src/ui/ChatMessages');
type Task = (typeof EMPTY_BOARD)['tasks'][number];
type Props = Parameters<typeof RoomChannel>[0];

const scout: AgentProfile = { id: 'scout', enabled: true, name: 'Scout', description: '', instructions: '', tools: [], skills: [], templates: [], sites: {}, canAsk: false, canBeAsked: true };
const room = { id: 'r1', name: 'Team offsite', members: ['scout'] } as unknown as Props['room'];
const task = (over: Partial<Task>): Task => ({ n: 1, round: 1, agentId: 'scout', agentName: 'Scout', title: 'Find a place', brief: { task: 'Find a place' }, state: 'done', replies: 0, comments: [], reassigned: 0, createdAt: 10, updatedAt: 90, begunAt: 11, ...over });
const turn: Message[] = [
  { role: 'user', parts: [{ type: 'text', text: 'Find a place' }], phases: [{ id: 'p', kind: 'start', label: 'Start', at: 12 }] },
  { role: 'assistant', parts: [{ type: 'reasoning', text: 'Twelve beds.' }, { type: 'tool_call', id: 'c', name: 'page__read', args: {} }] },
];
const row = { key: 'k1', title: 'x', agentId: 'scout', status: { state: 'working', lastTool: 'page.read' } } as unknown as Props['rows'][number];

let root: Root;
let box: HTMLElement;
beforeEach(() => { loadConversation.mockReset(); box = document.body.appendChild(document.createElement('div')); root = createRoot(box); });
afterEach(() => { act(() => root.unmount()); box.remove(); });
const runs = createRuns();
const stopped = vi.fn();
async function render(t: Task, view: ChatView = {}, over: Partial<Props> = {}) {
  const props: Props = { room, board: { ...EMPTY_BOARD, rounds: [{ n: 1, userMessage: '@Scout find a place', at: 5, direct: true }], tasks: [t] }, rows: t.row ? [row] : [], agents: [scout], runs, moderatorRow: 'mod', polling: 0, cards: {}, onAnswer: vi.fn(), onOpenRow: vi.fn(), onStopRow: stopped, onSay: () => Promise.resolve(undefined), threads: false, onThreads: vi.fn(), onModeratorChat: vi.fn(), onNewConversation: vi.fn(), ...over };
  await act(async () => root.render(createElement(ChatViewContext.Provider, { value: view }, createElement(RoomChannel, props))));
  await settle();
}
const icon = (name: string) => box.querySelector<HTMLButtonElement>(`.channel-bar button[aria-label="${name}"]`);
const click = (el: Element | null) => act(async () => (el as HTMLElement).click());
const chip = (says: string) => box.querySelector<HTMLButtonElement>(`.channel-chip button[aria-label$="${says}"]`);
const below = () => box.querySelector('.channel-did-steps')?.textContent;
const did = () => box.querySelector('.channel-steps')?.textContent;

describe("an agent's thoughts and tools behind its message's icons", () => {
  it('at work its chip says the tool it is on, and shows what it does as it goes', async () => {
    runs.set('k1', { messages: turn, live: [], working: true });
    await render(task({ state: 'working', row: 'k1' }));
    expect(chip('is at work')?.textContent).toContain('page.read');
    expect(below()).toBeUndefined();
    await click(chip('is at work'));
    expect(below()).toMatch(/^Twelve beds\..*page__read/s);
    await act(async () => runs.set('k1', { messages: turn, live: [{ kind: 'reasoning', text: 'By train.' }], working: true }));
    expect(below()).toMatch(/^Twelve beds\..*page__read.*By train\.$/s);
    await click(chip('is at work'));
    expect(below()).toBeUndefined();
    await click(box.querySelector('.channel-chips [aria-label="Stop Scout"]'));
    expect(stopped).toHaveBeenCalledWith('k1');
  });

  it('done, its chip stays under the message: what it did, of its saved conversation', async () => {
    loadConversation.mockResolvedValue({ history: turn });
    await render(task({ answer: 'Pine Lodge.', answeredAt: 40, conversationId: 'conv' }));
    await click(chip('answered'));
    await settle();
    expect(below()).toMatch(/^Twelve beds\..*page__read/s);
  });

  it("the moderator's chip shows its thoughts for that message, and each agent whether it would answer", async () => {
    const said: Message[] = [{ role: 'user', parts: [{ type: 'text', text: 'Where?', votes: { yes: ['Scout'], no: ['Writer'] } }], phases: [{ id: 'p', kind: 'start', label: 'Start', at: 12 }] }];
    runs.set('mod', { messages: said, live: [{ kind: 'reasoning', text: 'Scout knows places.' }], working: true });
    await render(task({ state: 'done' }), {}, { board: EMPTY_BOARD });
    expect([...box.querySelectorAll('.channel-chip')].map((c) => c.className)).toEqual(['channel-chip is-mod', 'channel-chip is-yes', 'channel-chip is-no']);
    await click(box.querySelector('[aria-label="Moderator is deciding who answers"]'));
    expect(below()).toBe('Scout knows places.');
    await act(async () => runs.set('mod', { messages: said, live: [], working: false }));
    expect(chip('wanted to answer, was not picked')).not.toBeNull();
    await act(async () => runs.keep(new Set()));
  });

  it('a message being asked about shows each agent as asked, then what it said', async () => {
    let voted: ((v: { yes: string[]; no: string[] }) => void) | undefined;
    const two = { room: { ...room, members: ['scout', 'writer'] }, agents: [scout, { ...scout, id: 'writer', name: 'Writer' }], board: EMPTY_BOARD, rows: [{ key: 'mod', status: { state: 'idle', given: 0 } }] as unknown as Props['rows'], polling: 1, onSay: (_: string, v: typeof voted) => { voted = v; return Promise.resolve(undefined); } };
    await render(task({}), {}, { ...two, polling: 0 });
    const write = box.querySelector<HTMLTextAreaElement>('.channel-main textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(write, 'Hello');
      write.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => void write.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    await render(task({}), {}, two);
    expect(box.querySelectorAll('.channel-chip.is-asking')).toHaveLength(2);
    await act(async () => voted!({ yes: ['Writer'], no: ['Scout'] }));
    expect([...box.querySelectorAll('.channel-chip')].map((c) => `${c.textContent} ${c.className}`)).toEqual([expect.stringMatching(/Writer channel-chip is-yes$/), expect.stringMatching(/Scout channel-chip is-no$/)]);
  });

  it('with its chat gone, its conversation is read once the message is pointed at', async () => {
    loadConversation.mockResolvedValue({ history: turn });
    await render(task({ answer: 'Pine Lodge.', answeredAt: 40, conversationId: 'conv' }));
    expect(loadConversation).not.toHaveBeenCalled();
    await click(icon('Thoughts of Scout'));
    await settle();
    expect(loadConversation).toHaveBeenCalledWith('conv');
    expect(did()).toBe('Twelve beds.');
    expect(icon('1 tool of Scout')).not.toBeNull();
  });

  it('a name taken in the box leaves the caret after it at once: what is typed next goes there', async () => {
    await render(task({}));
    const write = box.querySelector<HTMLTextAreaElement>('.channel-main textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(write, '@sc for May');
      write.setSelectionRange(3, 3);
      write.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => void write.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    expect([write.value, write.selectionStart, write.selectionEnd]).toEqual(['@Scout for May', 7, 7]);
  });

  it('with the reasoning hidden in Settings, only its tools show', async () => {
    runs.set('k1', { messages: turn, live: [], working: true });
    await render(task({ state: 'working', row: 'k1' }), { reasoning: 'hidden' });
    await click(chip('is at work'));
    expect(below()).not.toContain('Twelve beds.');
    expect(below()).toContain('page__read');
  });
});
