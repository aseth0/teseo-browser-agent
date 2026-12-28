// @vitest-environment jsdom
// A room's interface in the Agents Panel: its form (agents as cards to tick, found and filtered, its mark and
// colour in a popover, the rest folded under one line), its View menu (kept for it alone, rooms/views) and
// the board as that view says.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';
import { buttonNamed, pageGlobals, settle, typeInto } from './fakes/panel';
import type { AgentProfile } from '../src/agents/profiles';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
pageGlobals();
const storage = fakeStorage();
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { RoomForm, RoomBar } = await import('../src/entrypoints/manager/RoomParts');
const { RoomViewMenu } = await import('../src/entrypoints/manager/RoomView');
const { RoomMemoryMenu, memoryOf } = await import('../src/entrypoints/manager/ScopeMemory');
const { BoardPane } = await import('../src/entrypoints/manager/RoomBoard');
const { RoomPanel } = await import('../src/entrypoints/manager/RoomPanel');
const { DEFAULT_VIEW, loadRoomViews, saveDefaultRoomView, saveRoomView, resetRoomView, tidyView, viewOf, viewsOf } = await import('../src/rooms/views');
const { deleteRoom, saveRoom } = await import('../src/rooms/store');
const { boardKey } = await import('../src/rooms/board');
type Room = Awaited<ReturnType<typeof saveRoom>>;

const agent = (id: string, more: Partial<AgentProfile> = {}): AgentProfile => ({
  id, enabled: true, name: id[0]!.toUpperCase() + id.slice(1), description: `${id} things`, instructions: '', tools: ['a.b'], skills: [], templates: [], sites: {}, canAsk: false, canBeAsked: true, ...more,
});
const AGENTS = [
  agent('research', { icon: '🔎', description: 'Reads and compares sources' }),
  agent('writer', { icon: '✍️', description: 'Drafts text', sites: { 'docs.example.com': 'ask' }, onlyItsSites: true }),
  agent('analyst', { description: 'Reads tables' }),
  agent('quiet', { canBeAsked: false }),
  agent('off', { enabled: false }),
];

let root: Root;
let box: HTMLElement;
beforeEach(() => storage.reset());
afterEach(() => {
  if (!box) return;
  act(() => root.unmount());
  box.remove();
  box = undefined as unknown as HTMLElement;
});
async function render(el: ReturnType<typeof createElement>) {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () => root.render(el));
  await settle();
}
const button = (name: string) => buttonNamed(box, name);
const cards = () => [...box.querySelectorAll<HTMLLabelElement>('.room-agent-card')].map((c) => c.querySelector('b')!.textContent);
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click());

describe('room view: kept apart, by room', () => {
  it('one of another shape is tidied to the default, field by field; none set is the default', () => {
    // One kept before rooms had a channel: the channel, its tasks' sessions out of the sidebar.
    expect(tidyView({ opens: 'panel', compact: true, sidebar: true })).toEqual({ ...DEFAULT_VIEW, compact: true });
    expect(tidyView({ shows: 'board', columns: ['done', 'x', 'todo'], compact: 'yes', fold: false })).toEqual({ ...DEFAULT_VIEW, shows: 'board', columns: ['todo', 'done'], fold: false });
    expect(tidyView({ columns: [] }).columns).toEqual(DEFAULT_VIEW.columns); // never no column
    expect(viewsOf('junk')).toEqual({ rooms: {} });
    expect(viewOf({ rooms: {} }, 'r')).toEqual(DEFAULT_VIEW);
  });

  it('saved for one room, reset, a default for the others; a room deleted takes its own away', async () => {
    const r = await saveRoom({ name: 'Launch' });
    await saveRoomView(r.id, { ...DEFAULT_VIEW, shows: 'both' });
    expect(viewOf(await loadRoomViews(), r.id).shows).toBe('both');
    expect(viewOf(await loadRoomViews(), 'other').shows).toBe('channel'); // none of its own: the channel
    await saveDefaultRoomView({ ...DEFAULT_VIEW, compact: true });
    expect(viewOf(await loadRoomViews(), 'other').compact).toBe(true);
    await resetRoomView(r.id);
    expect(viewOf(await loadRoomViews(), r.id)).toEqual({ ...DEFAULT_VIEW, compact: true });
    await saveRoomView(r.id, DEFAULT_VIEW);
    await deleteRoom(r.id);
    expect((await loadRoomViews()).rooms).toEqual({});
    expect(storage.local.data.rooms).toEqual([]); // the rooms as they were stored: nothing of the view in them
  });
});

describe('room form', () => {
  it('its agents as cards: only those that Can be asked, counted, found and filtered; created with them', async () => {
    let saved: Room | undefined;
    await render(createElement(RoomForm, { agents: AGENTS, onDelete: async () => {}, onDone: (r?: Room) => void (saved = r) }));
    expect(cards()).toEqual(['Research', 'Writer', 'Analyst']);
    expect(box.querySelector('.room-form-count')!.textContent).toBe('0 of 3 chosen');
    expect(box.querySelector('.room-agent-card-meta')!.textContent).toBe('1 tool · every site');
    expect([...box.querySelectorAll('.room-agent-card-meta')][1]!.textContent).toBe('1 tool · only its site');
    await click(box.querySelectorAll<HTMLInputElement>('.room-agent-card input')[1]);
    expect(box.querySelector('.room-form-count')!.textContent).toBe('1 of 3 chosen');
    await typeInto(box.querySelector<HTMLInputElement>('input[aria-label="Find an agent"]')!, 'tables');
    expect(cards()).toEqual(['Analyst']);
    await typeInto(box.querySelector<HTMLInputElement>('input[aria-label="Find an agent"]')!, '');
    await click(button('Chosen'));
    expect(cards()).toEqual(['Writer']);
    await click(button('Others'));
    expect(cards()).toEqual(['Research', 'Analyst']);
    // Its mark and colour, in a popover from the mark.
    await click(button('Its mark and colour'));
    await typeInto(box.querySelector<HTMLInputElement>('.room-form-markpop input')!, '🚀');
    await click(box.querySelector('.room-form-markpop [role="radio"][aria-label="#22c55e"]'));
    // The rest, folded under one line that sums it up.
    expect(box.querySelector('.room-form-rules')!.hasAttribute('open')).toBe(false);
    expect(box.querySelector('.room-form-rules-sum')!.textContent).toBe('External memory · 3 replies · 6 hand-overs · 10 min');
    await typeInto(box.querySelector<HTMLInputElement>('input[aria-label="Name"]')!, 'Launch');
    await click(button('Create'));
    await settle();
    expect(saved).toMatchObject({ name: 'Launch', mark: '🚀', color: '#22c55e', members: ['writer'] });
  });

  it('a limit out of range opens the rest, and Save waits; an agent that can no longer be asked is said to leave', async () => {
    const room = await saveRoom({ name: 'Launch', members: ['research', 'quiet'] });
    await render(createElement(RoomForm, { room, agents: AGENTS, onDelete: async () => {}, onDone: () => {} }));
    expect(box.querySelector('.room-form-gone')!.textContent).toContain('One agent of the room can no longer be asked');
    expect(box.querySelector('.room-form-count')!.textContent).toBe('1 of 3 chosen');
    await click(box.querySelector('.room-form-rules summary'));
    await typeInto(box.querySelector<HTMLInputElement>('.room-form-limit input')!, '99');
    expect(box.querySelector('.room-form-rules')!.hasAttribute('open')).toBe(true);
    expect(button('Save')!.disabled).toBe(true);
  });
});

describe('room bar and View menu', () => {
  it("the bar shows the agents' faces; View picks what shows, saves for this room alone, Reset and Use as default", async () => {
    const picked: string[] = [];
    const room = await saveRoom({ name: 'Launch', members: ['research', 'writer'] });
    await render(createElement(RoomBar, { room, agents: AGENTS, onEdit: () => {}, view: createElement(RoomViewMenu, { room, views: { rooms: {} }, shown: 'panel', onShow: (v: string) => void picked.push(v) }) }));
    const faces = box.querySelector('.room-bar-faces')!;
    expect(faces.getAttribute('aria-label')).toBe('2 agents: 🔎 Research, ✍️ Writer');
    expect([...faces.querySelectorAll('.agent-face')].map((f) => f.textContent)).toEqual(['🔎', '✍️']);
    expect(box.querySelector('.room-view-button')!.textContent!.trim()).toBe('Panel'); // named after what shows
    await click(box.querySelector('.room-view-button'));
    expect(box.querySelector('[role="dialog"]')!.getAttribute('aria-label')).toBe('View of Launch');
    const shows = box.querySelector('[role="radiogroup"][aria-label="Show"]')!;
    expect([...shows.querySelectorAll('[role="radio"] b')].map((b) => b.textContent)).toEqual(['Channel', 'Both', 'Board', 'Panel', "Moderator's chat"]);
    await click([...shows.querySelectorAll<HTMLElement>('[role="radio"]')][2]);
    expect(picked).toEqual(['board']);
    expect(box.querySelector('[role="dialog"]')).toBeNull(); // picked: closed
    await click(box.querySelector('.room-view-button'));
    expect(button('Reset')!.disabled).toBe(true); // nothing of its own yet
    await click(button('Compact'));
    expect(box.querySelector('[aria-label="Opens on"]')).toBeNull(); // the tabs on the room's bar say it
    await settle();
    expect((await loadRoomViews()).rooms[room.id]).toMatchObject({ compact: true });
    expect(box.querySelector('.room-view-changed')).not.toBeNull();
    await click(button('Use as default'));
    await settle();
    expect((await loadRoomViews()).default).toMatchObject({ compact: true });
    // Escape closes it.
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(box.querySelector('[role="dialog"]')).toBeNull();
  });

  it("Memory on the bar lists the room's own items, latest first, and says what its runs see", async () => {
    const item = (id: string, title: string, updatedAt: number, projectId?: string) => ({ id, enabled: true, title, text: title, pinned: id === 'b', domains: id === 'b' ? ['example.com'] : [], agents: [], source: 'user' as const, createdAt: 1, updatedAt, ...(projectId && { projectId }) });
    const items = memoryOf([item('a', 'Older', 1, 'r1'), item('b', 'Newer', 2, 'r1'), item('c', 'Elsewhere', 3)], 'r1');
    await render(createElement(RoomMemoryMenu, { name: 'Launch', items, internal: false }));
    expect(button('Memory 2')).toBeDefined();
    await click(button('Memory 2'));
    const menu = box.querySelector('[role="dialog"]')!;
    expect(menu.getAttribute('aria-label')).toBe('Memory of Launch');
    expect([...menu.querySelectorAll('.scope-memory-title')].map((e) => e.textContent)).toEqual(['Newer', 'Older']);
    expect(menu.textContent).toContain('Written by you · example.com');
    expect(menu.textContent).toContain('and the rest of your memory too');
  });

  it("the Panel: the room's page, what needs you, its tasks, its agents beside, and a message to the room from its box", async () => {
    const room = await saveRoom({ name: 'Launch', description: 'The spring launch.', members: ['research', 'writer', 'analyst'] });
    const task = (n: number, state: string, agentId: string, more = {}) => ({ n, round: 1, agentId, agentName: agentId, title: `Task ${n}`, brief: { task: `Task ${n}` }, state, replies: 0, comments: [], reassigned: 0, createdAt: 1, updatedAt: 1, ...more });
    const board = { rounds: [{ n: 1, userMessage: 'Plan the launch', at: 1 }], tasks: [task(1, 'done', 'research'), task(2, 'working', 'research', { row: 'r2' }), task(3, 'blocked', 'writer', { reason: 'Needs the date from you' })], events: [] };
    const rows = [
      { key: 'r2', tabId: 1, status: { state: 'working', said: true, conversationId: 'c2', title: 'Task 2', step: 3, maxSteps: 30, lastTool: 'browser.read', agentName: 'Research', model: 'm', given: 0 } },
      { key: 'mod', status: { state: 'idle', said: true, conversationId: 'cm', title: 'Launch', step: 0, maxSteps: 30, agentName: 'Moderator', model: 'm', given: 0, answer: 'Two tasks are on the board.' } },
    ];
    const said: string[] = [];
    const opened: string[] = [];
    await render(createElement(RoomPanel, { room, board: board as never, rows: rows as never, agents: AGENTS, moderator: rows[1] as never, sessions: [], now: Date.now(), memory: [], projects: [], cards: {}, onAnswer: () => {}, onOpenRow: (k: string) => opened.push(k), onOpen: () => {}, onSay: (s: string) => said.push(s), onEdit: () => {} }));
    expect(box.querySelector('h1')!.textContent).toBe('Launch');
    expect(box.querySelector('[aria-label="Needs you"]')!.textContent).toContain('Needs the date from you');
    expect([...box.querySelectorAll('[aria-label="Tasks"] [role="listitem"]')].map((r) => r.querySelector('.project-row-title')!.textContent)).toEqual(['#1 Task 1', '#2 Task 2', '#3 Task 3']);
    const agentsList = box.querySelector('[aria-label="Agents"]')!;
    expect([...agentsList.querySelectorAll('li')].map((l) => l.getAttribute('aria-label'))).toEqual(['Research', 'Writer', 'Analyst']);
    const item = (name: string) => agentsList.querySelector<HTMLElement>(`li[aria-label="${name}"]`)!;
    expect(item('Research').textContent).toContain('#2 Task 2');
    expect(item('Research').textContent).toContain('browser.read · step 3/30');
    expect(item('Analyst').classList.contains('is-free')).toBe(true);
    await click(buttonNamed(item('Research'), 'Open'));
    expect(opened).toEqual(['r2']);
    const form = box.querySelector<HTMLFormElement>('form[aria-label="Write to Launch"]')!;
    await act(async () => typeInto(form.querySelector('input')!, 'Add a budget'));
    await act(async () => form.requestSubmit());
    expect(said).toEqual(['Add a budget']);
  });

  it('the board as its view says: only the columns kept, compact cards, earlier tasks shown when not folded', async () => {
    const room = await saveRoom({ name: 'Launch', members: ['research', 'writer'] });
    const task = (n: number, round: number, state: string, agentId = 'research') => ({ n, round, agentId, agentName: agentId, title: `Task ${n}`, brief: { task: `Task ${n}` }, state, replies: 0, comments: [], reassigned: 0, createdAt: 1, updatedAt: 1 });
    const board = { rounds: [{ n: 1, userMessage: 'a', at: 1, settled: true }, { n: 2, userMessage: 'b', at: 2 }], tasks: [task(1, 1, 'done'), task(2, 2, 'pending', 'writer'), task(3, 2, 'done')], events: [] };
    storage.local.data[boardKey(room.id)] = board;
    const props = { room, board: board as never, rows: [], agents: AGENTS, cards: {}, onAnswer: () => {}, onClose: () => {}, onOpenRow: () => {}, onStopRow: () => {} };
    await render(createElement(BoardPane, { ...props, view: { ...DEFAULT_VIEW, columns: ['todo', 'done'], compact: true } }));
    expect([...box.querySelectorAll('.room-column')].map((c) => c.getAttribute('aria-label'))).toEqual(['To do', 'Done']);
    expect(box.querySelectorAll('.room-task.compact')).toHaveLength(2); // #1 folded away
    expect([...box.querySelectorAll('.room-seat')].map((s) => s.textContent)).toEqual(['🔎Researchfree', '✍️Writer#2']);
    act(() => root.unmount());
    box.remove();
    await render(createElement(BoardPane, { ...props, view: { ...DEFAULT_VIEW, fold: false } }));
    expect(box.querySelectorAll('.room-task')).toHaveLength(3);
    expect(box.querySelectorAll('.room-column')).toHaveLength(4);
  });
});
