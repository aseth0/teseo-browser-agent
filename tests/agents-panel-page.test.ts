// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSecretDb, fakeStorage } from './fakes/browser';
import { buttonNamed, pageBrowser, pageGlobals, settle, typeInto } from './fakes/panel';
import type { ManagerStatus } from '../src/manager/protocol';

// The Agents Panel's page (Manager): every session in its list (its rows and the saved conversations),
// a new one started on a free tab, each saying what its chat tells it, one closed (asked first while its
// agent works), the rows of the last time back stopped, and a saved conversation opened in a new row.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
pageGlobals();
const storage = fakeStorage();
const secrets = fakeSecretDb();
const fake = pageBrowser(storage, {
  tabs: [
    { id: 1, windowId: 1, url: 'https://shop.example.com/a', title: 'Shop', active: true },
    { id: 2, windowId: 1, url: 'https://mail.example.test/inbox', title: 'Mail' },
  ],
});
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fake.browser }));

const { saveConversation, setPinned } = await import('../src/history/store');
const { MANAGER_ANSWER, MANAGER_IN_PROJECT, MANAGER_RUN, MANAGER_SAY, MANAGER_STATUS, MANAGER_STOP, MANAGER_STOPPED, MANAGER_TAKEN } = await import('../src/manager/protocol');
const { Manager } = await import('../src/entrypoints/manager/Manager');
const { agentStore, newAgentProfile } = await import('../src/agents/profiles');

let root: Root;
let box: HTMLElement;
async function open() {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () => root.render(createElement(Manager)));
  await settle(20);
}
const kids = () => box.querySelector('.manager-kids')?.getAttribute('aria-label'); // whose sessions the sidebar lists
const rows = () => [...box.querySelectorAll<HTMLElement>('.manager-list [role="list"] [role="listitem"], .manager-history-page [role="listitem"]')]; // the sidebar's and the History page's, not Home's
const frames = () => [...box.querySelectorAll<HTMLIFrameElement>('iframe.manager-frame')];
const button = (name: string, within: ParentNode = box) => buttonNamed(within, name);
// What a row's chat tells the page, from its own iframe.
const tell = (frame: HTMLIFrameElement, data: object) =>
  act(async () => void window.dispatchEvent(new MessageEvent('message', { data, origin: location.origin, source: frame.contentWindow })));
const status = (change: Partial<ManagerStatus>): ManagerStatus => ({ state: 'idle', said: false, conversationId: 'c', title: 'New conversation', step: 0, maxSteps: 15, agentName: 'Browser', model: 'm', given: 0, ...change });
// The sidebar's New menu, an item of it chosen.
async function newIn(item: 'New session' | 'New project' | 'New room') {
  await act(async () => button('New', box.querySelector('.manager-head')!)!.click());
  await act(async () => button(item, box.querySelector('[role="menu"]')!)!.click());
}
// Home's box, where New session leads, and its text.
const homeText = () => box.querySelector<HTMLTextAreaElement>('.home-start textarea');
// A plain session, of no project and no room, with no page: New session, then its first message in Home's box.
async function start(text = 'Hello') {
  await newIn('New session');
  await act(async () => typeInto(homeText()!, text));
  await act(async () => button('Send', box.querySelector('.home-start')!)!.click());
  await settle();
}
// A session started from the page of the project picked, with its first message.
async function startInProject(text: string) {
  const form = box.querySelector<HTMLElement>('div.start-box')!;
  await act(async () => typeInto(form.querySelector('textarea')!, text));
  await act(async () => button('Send', form)!.click());
  await settle();
}
const tabOf = (frame: HTMLIFrameElement) => new URL(frame.src, location.href).searchParams.get('tab');
const item = (text: string) => rows().find((r) => r.textContent!.includes(text))!;
// A sidebar row's ⋯: its actions are the items of its menu.
const menuOf = async (row: HTMLElement) => act(async () => row.querySelector<HTMLButtonElement>('.session-more')!.click());
// The History's page, under More in the sidebar's menu.
async function unfoldHistory() {
  await settle(); // the history read first
  if (!box.querySelector('.manager-nav-under')) await act(async () => box.querySelector<HTMLButtonElement>('.manager-nav-more')!.click());
  await act(async () => [...box.querySelectorAll<HTMLButtonElement>('.manager-nav-under .manager-nav-item')].find((b) => b.textContent === 'History')!.click());
  await settle();
}

beforeEach(() => {
  localStorage.clear(); // the page's layout: the list, the history folded
  storage.reset();
  secrets.data.clear();
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

describe('the Agents Panel page', () => {
  it('starts on the overview, saying how to start a session', async () => {
    await open();
    expect(rows()).toHaveLength(0);
    expect(box.querySelector('section[aria-label="Current"]')!.textContent).toContain('Nothing open: start one from the box on Home, with New session.');
    expect(box.textContent).toContain('Nothing at work');
  });

  it('New session shows Home with the caret in its box, from the New menu, the sidebar and the folded strip, and opens no chat', async () => {
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    await open();
    const focused = () => document.activeElement === homeText();
    const away = async (to: string) => {
      await act(async () => button(to)!.click());
      await settle();
      expect(focused()).toBe(false);
    };
    expect(focused()).toBe(false); // opened on Home, the focus is left alone
    const inNav = () => button('New session', box.querySelector('.manager-nav')!)!;
    await away('MCP');
    await newIn('New session');
    expect(focused()).toBe(true);
    await away('Docs cleanup');
    await act(async () => inNav().click());
    expect(focused()).toBe(true);
    expect(box.querySelector('.project-page')).toBeNull();
    // With Home shown: the box again, its text kept, the caret at its end.
    await act(async () => typeInto(homeText()!, 'Compare'));
    homeText()!.setSelectionRange(0, 0);
    act(() => homeText()!.blur());
    await act(async () => inNav().click());
    expect(focused()).toBe(true);
    expect([homeText()!.value, homeText()!.selectionStart]).toEqual(['Compare', 7]);
    // Over a form: it closes.
    await newIn('New project');
    expect(box.querySelector('.project-form')).not.toBeNull();
    await act(async () => inNav().click());
    expect(box.querySelector('.project-form')).toBeNull();
    expect(focused()).toBe(true);
    // Folded. And Home by its own button then does not take the focus.
    await away('Projects');
    await act(async () => button('Hide the sidebar')!.click());
    await act(async () => button('New session', box.querySelector('.manager-rail')!)!.click());
    expect(focused()).toBe(true);
    await away('MCP');
    await act(async () => button('Home', box.querySelector('.manager-rail')!)!.click());
    expect(homeText()).not.toBeNull();
    expect(focused()).toBe(false);
    expect(frames()).toHaveLength(0);
  });

  it('New session leaves the session shown open, and Home shows in its place', async () => {
    await open();
    await start();
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ agentId: 'browser', said: true }) });
    await vi.waitFor(() => expect(frames()[0]!.hidden).toBe(false));
    await newIn('New session');
    expect(frames()).toHaveLength(1);
    expect(frames()[0]!.hidden).toBe(true);
    expect(document.activeElement).toBe(homeText());
  });

  it('a new session gets a row and a chat with no page, kept once it says something; another gets its own', async () => {
    await open();
    await start();
    expect(rows()).toHaveLength(1);
    expect(frames()).toHaveLength(1);
    expect(tabOf(frames()[0]!)).toBeNull(); // a tab of its own only when a page tool needs one
    expect(new URL(frames()[0]!.src, location.href).searchParams.get('conversation')).toBeNull();
    expect(storage.local.data.managerRows).toEqual([]);
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ said: true, conversationId: 'c1', title: 'Sort the inbox', tabId: 1 }) });
    await settle();
    expect(storage.local.data.managerRows).toEqual([expect.objectContaining({ tabId: 1, conversationId: 'c1', title: 'Sort the inbox' })]);
    // Another one, with no page either.
    await start();
    expect(frames()).toHaveLength(2);
    expect(tabOf(frames()[1]!)).toBeNull();
  });

  it("an agent picked in Search opens an empty chat with it, of no project and with no page", async () => {
    await agentStore.save({ ...newAgentProfile(), id: 'writer', name: 'Writer' });
    await open();
    await act(async () => button('Search', box.querySelector('.manager-nav')!)!.click());
    await act(async () => button('Agents', box.querySelector('.search-palette-tabs')!)!.click());
    await act(async () => [...box.querySelectorAll<HTMLButtonElement>('.search-palette-item')].find((b) => b.textContent!.includes('Writer'))!.click());
    await settle();
    expect(frames()).toHaveLength(1);
    const params = new URL(frames()[0]!.src, location.href).searchParams;
    expect([params.get('agent'), params.get('project'), params.get('tab')]).toEqual(['writer', null, null]);
    const said = vi.spyOn(frames()[0]!.contentWindow!, 'postMessage');
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ agentId: 'writer' }) });
    await settle();
    expect(said.mock.calls.map(([m]) => (m as { type: string }).type)).not.toContain(MANAGER_SAY); // empty: nothing sent
  });

  it("Home's box starts a plain session with its text, given to its chat once it is there, and shows it", async () => {
    await agentStore.save({ ...newAgentProfile(), id: 'writer', name: 'Writer' });
    await open();
    await start(); // another is left as it is
    await act(async () => button('Home', box.querySelector('.manager-head')!)!.click());
    const agent = box.querySelector<HTMLSelectElement>('.home-start select[aria-label="Its agent"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(agent, 'writer');
      agent.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => typeInto(box.querySelector<HTMLTextAreaElement>('.home-start textarea')!, 'Compare the prices'));
    await act(async () => button('Send', box.querySelector('.home-start')!)!.click());
    await settle();
    expect(frames()).toHaveLength(2);
    const frame = frames()[1]!;
    const params = new URL(frame.src, location.href).searchParams;
    expect([params.get('agent'), params.get('project'), params.get('tab')]).toEqual(['writer', null, null]);
    const said = vi.spyOn(frame.contentWindow!, 'postMessage');
    await tell(frame, { type: MANAGER_STATUS, status: status({ agentId: 'writer' }) });
    await settle();
    expect(said.mock.calls.map(([m]) => m).filter((m) => (m as { type: string }).type === MANAGER_SAY)).toEqual([{ type: MANAGER_SAY, text: 'Compare the prices', shown: 'Compare the prices' }]);
    await vi.waitFor(() => expect(frame.hidden).toBe(false));
    expect(box.querySelector('.overview')).toBeNull();
  });

  it("Home's box starts a session in the project chosen, and writes to the room chosen, which opens on its channel", async () => {
    await agentStore.save({ ...newAgentProfile(), id: 'research', name: 'Research', canBeAsked: true });
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    storage.local.data.rooms = [{ id: 'r1', name: 'Team offsite', mark: 'T', color: '#22c55e', members: ['research'], createdAt: 1 }];
    const sendTo = async (where: string, text: string) => {
      const to = box.querySelector<HTMLSelectElement>('.home-start select[aria-label="Where it goes"]')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(to, where);
        to.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await act(async () => typeInto(box.querySelector<HTMLTextAreaElement>('.home-start textarea')!, text));
      await act(async () => button('Send', box.querySelector('.home-start')!)!.click());
      await settle(20);
    };
    await open();
    await sendTo('project:p1', 'Fix the links');
    expect(new URL(frames()[0]!.src, location.href).searchParams.get('project')).toBe('p1');
    expect(kids()).toBe('Sessions of Docs cleanup');
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({}) });
    await act(async () => button('Home', box.querySelector('.manager-head')!)!.click());
    await sendTo('room:r1', 'Find a venue');
    expect(frames()).toHaveLength(2);
    const frame = frames()[1]!;
    expect(new URL(frame.src, location.href).searchParams.get('room')).toBe('r1');
    expect(kids()).toBe('Sessions of Team offsite');
    expect(box.querySelector('.channel-box')!.closest('.manager')!.textContent).toContain('Find a venue'); // shown at once, as one written there
    const said = vi.spyOn(frame.contentWindow!, 'postMessage');
    await tell(frame, { type: MANAGER_STATUS, status: status({ agentId: 'room-moderator' }) });
    await settle();
    const texts = said.mock.calls.map(([m]) => m as { type: string; text: string }).filter((m) => m.type === MANAGER_SAY);
    expect(texts).toHaveLength(1);
    expect(texts[0]!.text).toContain('Find a venue');
  });

  it("a session says what its chat tells: working, then waiting for you, then done, or failed", async () => {
    await open();
    await start();
    const frame = frames()[0]!;
    await tell(frame, { type: MANAGER_STATUS, status: status({ state: 'working', title: 'Find a gift', url: 'https://shop.example.com/a', step: 2, turnStartedAt: Date.now(), lastTool: 'browser.find' }) });
    expect(rows()[0]!.textContent).toContain('Find a gift');
    expect(rows()[0]!.textContent).toContain('browser.find · 2/15');
    await tell(frame, { type: MANAGER_STATUS, status: status({ state: 'waiting', title: 'Find a gift' }) });
    expect(rows()[0]!.textContent).toContain('Waiting for you');
    expect(box.querySelector('.manager-home .manager-badge')!.textContent).toBe('1'); // on the page's name, which leads Home
    expect(rows()[0]!.closest('section')!.getAttribute('aria-label')).toBe('Needs you');
    expect(rows()[0]!.querySelector('.session-answer')!.textContent).toBe('Answer');
    await tell(frame, { type: MANAGER_STATUS, status: status({ state: 'idle', said: true, title: 'Find a gift', url: 'https://shop.example.com/a' }) });
    expect(rows()[0]!.textContent).toContain('Done');
    await tell(frame, { type: MANAGER_STATUS, status: status({ state: 'idle', said: true, failed: true, title: 'Find a gift' }) });
    expect(rows()[0]!.textContent).toContain('Failed');
  });

  it('a message from a page that is not one of its chats changes nothing', async () => {
    await open();
    await start();
    await act(async () => void window.dispatchEvent(new MessageEvent('message', { data: { type: MANAGER_STATUS, status: status({ said: true, title: 'Forged' }) }, origin: location.origin, source: window })));
    await act(async () => void window.dispatchEvent(new MessageEvent('message', { data: { type: MANAGER_STATUS, status: status({ said: true, title: 'Forged' }) }, origin: 'https://evil.example.com', source: frames()[0]!.contentWindow })));
    expect(rows()[0]!.textContent).not.toContain('Forged');
  });

  it('an idle session is closed at once, with its chat', async () => {
    await open();
    await start();
    await menuOf(rows()[0]!);
    await act(async () => button('Close', rows()[0]!)!.click());
    expect(rows()).toHaveLength(0);
    expect(frames()).toHaveLength(0);
  });

  it('a working session asks first, has its chat stop, and goes once the chat says it stopped', async () => {
    await open();
    await start();
    const frame = frames()[0]!;
    const toChat = vi.spyOn(frame.contentWindow!, 'postMessage');
    await tell(frame, { type: MANAGER_STATUS, status: status({ state: 'working', turnStartedAt: Date.now() }) });
    await menuOf(rows()[0]!);
    await act(async () => button('Close', rows()[0]!)!.click());
    const ask = rows()[0]!.querySelector('[role="group"][aria-label="Stop this agent and close its session?"]')!;
    await act(async () => button('Close', ask)!.click());
    expect(toChat).toHaveBeenCalledWith({ type: MANAGER_STOP }, location.origin);
    expect(rows()).toHaveLength(1);
    await tell(frame, { type: MANAGER_STOPPED });
    expect(rows()).toHaveLength(0);
  });

  it("a sidebar row: its second line always, and one ⋯ whose menu names what applies to it; Escape closes it and gives the focus back", async () => {
    await open();
    await start();
    const row = rows()[0]!;
    expect(row.querySelector('.session-sub')).not.toBeNull(); // not shown, not needing you: still two lines
    expect(row.querySelectorAll('.session-actions button')).toHaveLength(1); // the ⋯ alone, no row of buttons
    const more = row.querySelector<HTMLButtonElement>('.session-more')!;
    expect(more.getAttribute('aria-label')).toMatch(/^Actions for /);
    expect(more.getAttribute('aria-haspopup')).toBe('menu');
    await menuOf(row);
    const menu = row.querySelector<HTMLElement>('[role="menu"]')!;
    expect(menu.getAttribute('aria-label')).toBe(more.getAttribute('aria-label'));
    // Idle, of no page, never saved: Close only.
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent!.trim())).toEqual(['Close']);
    expect(document.activeElement).toBe(menu.querySelector('[role="menuitem"]'));
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(row.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it('each chat is told the tabs the others work on, again when one moves to another tab', async () => {
    await open();
    await start();
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ said: true, conversationId: 'c1', tabId: 1 }) });
    await start();
    const second = vi.spyOn(frames()[1]!.contentWindow!, 'postMessage');
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ said: true, conversationId: 'c1', tabId: 3 }) });
    await settle();
    expect(second).toHaveBeenLastCalledWith({ type: MANAGER_TAKEN, tabs: [3] }, location.origin);
  });

  it('rows of the last time come back stopped, those whose conversation is gone left out', async () => {
    await saveConversation({ id: 'kept', createdAt: 1, updatedAt: Date.now(), history: [{ role: 'user', parts: [{ type: 'text', text: 'Track the parcel' }] }] });
    storage.local.data.managerRows = [
      { key: 'a', tabId: 1, conversationId: 'kept', title: 'Track the parcel', agentName: 'Browser', url: 'https://shop.example.com/a' },
      { key: 'b', tabId: 2, conversationId: 'deleted', title: 'Gone' },
    ];
    await open();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.textContent).toContain('Track the parcel');
    expect(rows()[0]!.querySelector<HTMLElement>('.session-main')!.title).toContain('Stopped'); // one line: the rest in its tooltip
    expect(frames()).toHaveLength(0); // a stopped one has no chat until it goes on
    // Clicked, it goes on on its tab (still open on the same site).
    await act(async () => rows()[0]!.querySelector<HTMLButtonElement>('.session-main')!.click());
    await settle();
    expect(frames()).toHaveLength(1);
    const url = new URL(frames()[0]!.src, location.href).searchParams;
    expect([url.get('tab'), url.get('conversation')]).toEqual(['1', 'kept']);
  });

  it('lists the saved conversations; one opens in a new row, on a tab open on its site, with its agent', async () => {
    await saveConversation({ id: 'mail', createdAt: 1, updatedAt: 2, site: 'https://mail.example.test/inbox', agentId: 'sorter', history: [{ role: 'user', parts: [{ type: 'text', text: 'Sort the inbox' }] }] });
    await open();
    expect(rows()).toHaveLength(0); // in the history, folded
    await unfoldHistory();
    expect(item('Sort the inbox').querySelector<HTMLElement>('.session-main')!.title).toContain('Saved');
    await act(async () => item('Sort the inbox').querySelector<HTMLButtonElement>('.session-main')!.click());
    await settle();
    expect(frames()).toHaveLength(1);
    const url = new URL(frames()[0]!.src, location.href).searchParams;
    expect([url.get('tab'), url.get('conversation'), url.get('agent')]).toEqual(['2', 'mail', 'sorter']);
    expect(rows()).toHaveLength(1); // listed once: as its row
  });

  it('searches the list, its box behind a button', async () => {
    await saveConversation({ id: 'a', createdAt: 1, updatedAt: 2, history: [{ role: 'user', parts: [{ type: 'text', text: 'Plan the trip' }] }] });
    await setPinned('a', true);
    await saveConversation({ id: 'b', createdAt: 1, updatedAt: 3, history: [{ role: 'user', parts: [{ type: 'text', text: 'Read the news' }] }] });
    await open();
    await unfoldHistory();
    expect(rows()).toHaveLength(2);
    expect(box.querySelector('input[type="search"]')).toBeNull();
    await act(async () => button('Search sessions')!.click());
    const search = box.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'trip');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(rows().map((r) => r.querySelector('.session-title')!.textContent)).toEqual(['Plan the trip']);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, '');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(rows()).toHaveLength(2);
    // Closed, what was searched for goes with it.
    await act(async () => button('Search sessions')!.click());
    expect(box.querySelector('input[type="search"]')).toBeNull();
  });

  it('a chat opened shows once it has its conversation; until then the overview stays', async () => {
    await saveConversation({ id: 'mail', createdAt: 1, updatedAt: 2, history: [{ role: 'user', parts: [{ type: 'text', text: 'Sort the inbox' }] }] });
    await open();
    await unfoldHistory();
    await act(async () => item('Sort the inbox').querySelector<HTMLButtonElement>('.session-main')!.click());
    await settle();
    expect(frames()[0]!.hidden).toBe(true);
    expect(box.querySelector('.overview')).not.toBeNull();
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ said: false, conversationId: 'mail' }) }); // not read yet
    expect(frames()[0]!.hidden).toBe(true);
    expect(item('Sort the inbox').closest('section')!.getAttribute('aria-label')).toBe('Done'); // with the others, done, while it loads
    expect(item('Sort the inbox').textContent).not.toContain('New');
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ said: true, conversationId: 'mail', title: 'Sort the inbox' }) });
    expect(frames()[0]!.hidden).toBe(true); // its bars laid out first
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(frames()[0]!.hidden).toBe(false);
    expect(box.querySelector('.overview')).toBeNull();
  });

  it('Home lists what needs you, and answers a session\'s card without opening its chat', async () => {
    await open();
    await start();
    const frame = frames()[0]!;
    await tell(frame, { type: MANAGER_STATUS, status: status({ state: 'waiting', said: true, title: 'Find a gift' }) });
    await act(async () => button('Home')!.click());
    const card = { kind: 'access', id: 'a1', host: 'shop.example.com', reason: 'Read the page' };
    await tell(frame, { type: MANAGER_RUN, messages: [], live: [], working: true, confirmations: [card] });
    const needs = box.querySelector<HTMLElement>('.overview section[aria-label="Needs you"]')!;
    expect(needs.textContent).toContain('Find a gift');
    expect(needs.querySelector('.child-cards')).not.toBeNull();
    const toChat = vi.spyOn(frame.contentWindow!, 'postMessage');
    const allow = [...needs.querySelectorAll<HTMLButtonElement>('.child-cards button')].find((b) => /^Allow/.test(b.textContent ?? ''))!;
    await act(async () => allow.click());
    expect(toChat).toHaveBeenCalledWith({ type: MANAGER_ANSWER, answer: expect.objectContaining({ id: 'a1' }) }, location.origin);
    // No calendar on Home: it is the History's, its other view (List or Calendar, kept), with its own views
    // (Month, Week, Day), the one chosen kept too. Not in the sidebar, and no Calendar page apart.
    expect(box.querySelector('.overview section[aria-label="Calendar"]')).toBeNull();
    expect(button('Calendar', box.querySelector('.manager-side')!)).toBeUndefined();
    await unfoldHistory();
    const page = box.querySelector<HTMLElement>('.manager-history-page')!;
    const shownAs = page.querySelector<HTMLElement>('[aria-label="Show as"]')!;
    expect(button('List', shownAs)!.getAttribute('aria-pressed')).toBe('true');
    expect(page.querySelector('section[aria-label="Calendar"]')).toBeNull();
    await act(async () => button('Calendar', shownAs)!.click());
    expect(localStorage.getItem('manager:history-view')).toBe('calendar');
    const calendar = page.querySelector<HTMLElement>('section[aria-label="Calendar"]')!;
    expect(page.querySelector('[role="listitem"]')).toBeNull(); // in place of the list
    expect(page.querySelector('.side-sessions-filter')).not.toBeNull(); // the filter is both views'
    await act(async () => button('Week', calendar.querySelector<HTMLElement>('[aria-label="View"]')!)!.click());
    expect(localStorage.getItem('manager:calendar')).toBe('week');
    expect(button('Week', calendar)!.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the Projects and Rooms sections with none in them, each with a line that makes the first', async () => {
    await open();
    const projects = box.querySelector<HTMLElement>('.manager-list section[aria-label="Projects"]')!;
    const rooms = box.querySelector<HTMLElement>('.manager-list section[aria-label="Rooms"]')!;
    expect(rooms).not.toBeNull();
    await act(async () => button('New project', projects)!.click());
    expect(box.querySelector('.project-form')).not.toBeNull();
  });

  it('the sidebar folds to a narrow strip and back, as it was left', async () => {
    await open();
    await act(async () => button('Hide the sidebar')!.click());
    expect(box.querySelector('.manager-side')).toBeNull();
    expect(box.querySelector('nav.manager-rail')).not.toBeNull();
    expect(localStorage.getItem('manager:list')).toBe('folded');
    await act(async () => button('Show the sidebar')!.click());
    expect(box.querySelector('.manager-side')).not.toBeNull();
    expect(localStorage.getItem('manager:list')).toBe('shown');
  });

  it("the History is a page, under More in the sidebar's menu: 30 at a time, searched, and kept as the page left", async () => {
    for (let i = 0; i < 32; i++) await saveConversation({ id: `c${i}`, createdAt: 1, updatedAt: 1 + i, history: [{ role: 'user', parts: [{ type: 'text', text: `Task ${i}` }] }] });
    await open();
    // Not in the sidebar: More is folded, and unfolds to History.
    expect(box.querySelector('.manager-list .session-history')).toBeNull();
    expect(box.querySelector('.manager-nav-more')!.getAttribute('aria-expanded')).toBe('false');
    expect(rows()).toHaveLength(0);
    await unfoldHistory();
    const page = box.querySelector<HTMLElement>('.manager-history-page')!;
    expect(page.querySelector('.session-history-title')!.textContent).toBe('History32');
    expect(page.querySelector('.side-sessions-filter')).not.toBeNull();
    expect(button('History', box.querySelector('.manager-nav-under')!)!.getAttribute('aria-current')).toBe('true');
    expect(rows()).toHaveLength(30);
    await act(async () => button('Show 2 more')!.click());
    expect(rows()).toHaveLength(32);
    expect(localStorage.getItem('manager:page')).toBe('history');
    await act(async () => button('Search sessions')!.click());
    const search = box.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'Task 31');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(rows().map((r) => r.querySelector('.session-title')!.textContent)).toEqual(['Task 31']);
    // Home again: the page goes, and More stays unfolded as left.
    await act(async () => button('Home')!.click());
    expect(box.querySelector('.manager-history-page')).toBeNull();
    expect(box.querySelector('.manager-nav-more')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('a project: made from the sidebar\'s New, picked in its section, lists only its sessions, and a session started in it is of it', async () => {
    await saveConversation({ id: 'other', createdAt: 1, updatedAt: 2, history: [{ role: 'user', parts: [{ type: 'text', text: 'Read the news' }] }] });
    await open();
    await newIn('New project');
    const name = box.querySelector<HTMLInputElement>('.project-form input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Billing migration');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Create')!.click());
    await settle();
    // Picked once made: open in the sidebar, nothing under it yet; its own page, with its own head (no bar).
    expect(kids()).toBe('Sessions of Billing migration');
    expect(button('Billing migration')!.getAttribute('aria-current')).toBe('true');
    expect(box.querySelector('.project-page h1')!.textContent).toBe('Billing migration');
    expect(box.querySelector('.project-bar')).toBeNull();
    expect(box.querySelector('.project-page')!.textContent).toContain('No sessions yet: write above to start the first.');
    expect(box.querySelector('.manager-kids .session-history-head')).toBeNull();
    await startInProject('Plan the move');
    const project = (storage.local.data.projects as { id: string }[])[0]!.id;
    expect(new URL(frames()[0]!.src, location.href).searchParams.get('project')).toBe(project);
    expect(tabOf(frames()[0]!)).toBeNull(); // with no page, until a page tool needs one
    expect(box.querySelectorAll('.manager-kids [role="listitem"]')).toHaveLength(1);
    // Its session open: the bar leads back to its panel.
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ said: true, title: 'Plan the move' }) });
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(box.querySelector('.project-bar')!.textContent).toContain('Plan the move');
    await act(async () => button('Back to Billing migration')!.click());
    expect(box.querySelector('.project-page')).not.toBeNull();
    // Its page lists it by day; started from the page's box, a session of it with the agent chosen and its first
    // message handed to its chat once that is there.
    expect(box.querySelector('.project-day h3')!.textContent).toBe('Today');
    expect(box.querySelector('.project-row')!.textContent).toContain('Plan the move');
    const form = box.querySelector<HTMLElement>('div.start-box')!;
    await act(async () => typeInto(form.querySelector('textarea')!, 'Draft the checklist'));
    await act(async () => button('Send', form)!.click());
    await settle();
    expect(frames()).toHaveLength(2);
    expect(new URL(frames()[1]!.src, location.href).searchParams.get('project')).toBe(project);
    expect(tabOf(frames()[1]!)).toBeNull();
    const said = vi.spyOn(frames()[1]!.contentWindow!, 'postMessage');
    await tell(frames()[1]!, { type: MANAGER_STATUS, status: status({}) });
    expect(said).toHaveBeenCalledWith(expect.objectContaining({ type: MANAGER_SAY, text: 'Draft the checklist', shown: 'Draft the checklist' }), location.origin);
    // Home: in Current, the project's two that are open here (the other conversation is in the History).
    await act(async () => button('Home')!.click());
    expect(kids()).toBeUndefined();
    expect(rows()).toHaveLength(2);
    expect(rows().every((r) => r.querySelector('.project-mark'))).toBe(true);
    await unfoldHistory();
    expect(box.querySelector('.manager-history-page .session-history-title')!.textContent).toBe('History1');
  });

  it("a room: made from the sidebar's New with its agents, picked shows its moderator's chat, with no page", async () => {
    await agentStore.save({ ...newAgentProfile(), id: 'research', name: 'Research', description: 'Reads pages', canBeAsked: true });
    await open();
    await newIn('New room');
    const name = box.querySelector<HTMLInputElement>('.room-form input[aria-label="Name"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Team offsite');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...box.querySelectorAll<HTMLInputElement>('.room-agent-card input[type="checkbox"]')][0]!.click());
    await act(async () => button('Create')!.click());
    await settle();
    const saved = (storage.local.data.rooms as { id: string; members: string[] }[])[0]!;
    expect(saved.members).toEqual(['research']);
    expect(storage.local.data.projects ?? []).toEqual([]); // apart from the projects
    // Picked once made: its name over the list, picked in the sidebar, its moderator's chat under its bar.
    expect(kids()).toBe('Sessions of Team offsite');
    expect(box.querySelector('.manager-kids .session-group-head')).toBeNull(); // its moderator's conversations, one plain list
    expect(button('Room: Team offsite')!.getAttribute('aria-current')).toBe('true');
    const src = new URL(frames()[0]!.src, location.href).searchParams;
    expect([src.get('agent'), src.get('project'), src.get('room'), src.get('tab')]).toEqual(['room-moderator', saved.id, saved.id, null]);
    expect(box.querySelector('.room-bar')).not.toBeNull();
  });

  it("a saved conversation moves to a project from its row: it leaves Home's list for the project's, and what needs you is counted on it", async () => {
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    await saveConversation({ id: 'a', createdAt: 1, updatedAt: 2, history: [{ role: 'user', parts: [{ type: 'text', text: 'Fix the links' }] }] });
    await open();
    await unfoldHistory();
    await act(async () => button('Move to a project', item('Fix the links'))!.click());
    await act(async () => [...box.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find((b) => b.textContent!.includes('Docs cleanup'))!.click());
    await settle();
    expect((storage.local.data.convIndex as { projectId?: string }[])[0]!.projectId).toBe('p1');
    // Gone from Home's list; under its project once it is open, its count beside its name.
    expect(rows()).toHaveLength(0);
    expect(button('Docs cleanup')!.textContent).toBe('DDocs cleanup1');
    await act(async () => button('Docs cleanup')!.click());
    expect(kids()).toBe('Sessions of Docs cleanup');
    await act(async () => box.querySelector<HTMLButtonElement>('.manager-kids .session-history-head[aria-expanded="false"]')?.click()); // its own history, folded under it
    expect(item('Fix the links')).toBeDefined();
    // A session of the project that waits for you: counted on the project, and on Home, from anywhere.
    await startInProject('Rename the pages');
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ state: 'waiting', said: true, title: 'Rename the pages' }) });
    await act(async () => button('Home')!.click());
    expect(rows().some((r) => r.textContent!.includes('Rename the pages'))).toBe(true); // open here: listed with its project's mark
    expect(button('Docs cleanup')!.querySelector('.manager-badge')!.textContent).toBe('1');
    expect(box.querySelector('.manager-home .manager-badge')!.textContent).toBe('1');
  });

  it('a project chosen in a chat moves its session: its row, and its conversation once saved', async () => {
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    await saveConversation({ id: 'c1', createdAt: 1, updatedAt: 2, history: [{ role: 'user', parts: [{ type: 'text', text: 'Fix the links' }] }] });
    await open();
    await start();
    const atHome = () => (rows()[0]!.querySelector('.project-mark') ? 'its project' : 'Home'); // its row, listed while open: with its project's mark, or none
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ title: 'Fix the links' }) });
    expect(atHome()).toBe('Home');
    // Not saved yet: its row is of the project.
    await tell(frames()[0]!, { type: MANAGER_IN_PROJECT, projectId: 'p1' });
    expect(atHome()).toBe('its project');
    // Saved: its conversation moves too.
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ said: true, conversationId: 'c1', title: 'Fix the links' }) });
    await tell(frames()[0]!, { type: MANAGER_IN_PROJECT });
    await settle();
    expect(atHome()).toBe('Home');
    await tell(frames()[0]!, { type: MANAGER_IN_PROJECT, projectId: 'p1' });
    await settle();
    expect((storage.local.data.convIndex as { id: string; projectId?: string }[]).find((c) => c.id === 'c1')!.projectId).toBe('p1');
    expect(atHome()).toBe('its project');
  });

  it('a session moved takes the agents it started along: their saved conversations and their chats', async () => {
    const { PANEL_START } = await import('../src/core/protocol');
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    for (const id of ['parent', 'child']) await saveConversation({ id, createdAt: 1, updatedAt: 2, history: [{ role: 'user', parts: [{ type: 'text', text: id }] }] });
    await open();
    await start();
    const parent = new URL(frames()[0]!.src, 'https://x.test/').searchParams.get('row')!;
    await tell(frames()[0]!, { type: MANAGER_STATUS, status: status({ said: true, conversationId: 'parent', title: 'Fix the links' }) });
    await act(async () => void fake.runtime.onMessage.emit(
      { type: PANEL_START, parent, agentName: 'Worker', message: { text: 'Check the images', shown: 'Check the images' }, url: 'https://shop.example.com/', max: 3 },
      { url: fake.runtime.getURL('/manager.html') }, () => undefined));
    await settle();
    expect(frames()).toHaveLength(2);
    await tell(frames()[1]!, { type: MANAGER_STATUS, status: status({ said: true, conversationId: 'child', title: 'Check the images', agentName: 'Worker' }) });
    const toChild = vi.spyOn(frames()[1]!.contentWindow!, 'postMessage');
    const toParent = vi.spyOn(frames()[0]!.contentWindow!, 'postMessage');
    // Chosen in the parent's chat: both conversations move, and the child's chat is told (the parent's knows).
    await tell(frames()[0]!, { type: MANAGER_IN_PROJECT, projectId: 'p1' });
    await settle();
    const of = (id: string) => (storage.local.data.convIndex as { id: string; projectId?: string }[]).find((c) => c.id === id)!.projectId;
    expect([of('parent'), of('child')]).toEqual(['p1', 'p1']);
    const moved = (spy: typeof toChild) => spy.mock.calls.map(([m]) => m as { type: string; projectId?: string }).filter((m) => m.type === MANAGER_IN_PROJECT);
    expect(moved(toChild)).toEqual([{ type: MANAGER_IN_PROJECT, projectId: 'p1' }]);
    expect(moved(toParent)).toEqual([]);
  });

  it("a project's and a room's row: a pencil on it opens its form; a project's page and a room's bar list its memory", async () => {
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1, memory: 'internal' }];
    storage.local.data.rooms = [{ id: 'r1', name: 'Team offsite', mark: 'T', color: '#0ea5e9', members: [], createdAt: 1 }];
    const item = (id: string, title: string, projectId?: string) => ({ id, enabled: true, title, text: title, pinned: false, domains: [], agents: [], source: 'model', createdAt: 1, updatedAt: 1, ...(projectId && { projectId }) });
    storage.local.data.memory = { user: [item('m1', 'Links use relative paths', 'p1'), item('m2', 'Lunch for twenty', 'r1'), item('m3', 'Outside of both')], disabledBuiltins: [] };
    await open();
    // The pencils: one per row, each opening its own form.
    await act(async () => button('Edit Docs cleanup')!.click());
    expect(box.querySelector<HTMLInputElement>('.project-form input')!.value).toBe('Docs cleanup');
    await act(async () => button('Edit the room Team offsite')!.click());
    expect(box.querySelector('form.room-form')!.getAttribute('aria-label')).toBe('Edit Team offsite');
    // The project's page: its memory alone, and that its sessions see only it.
    await act(async () => button('Docs cleanup')!.click());
    await settle();
    const memory = box.querySelector<HTMLElement>('section[aria-label="Memory"]')!;
    expect([...memory.querySelectorAll('.scope-memory-title')].map((e) => e.textContent)).toEqual(['Links use relative paths']);
    expect(memory.textContent).toContain('Its sessions see only these.');
  });

  it('the sidebar unfolds only the project picked: none on Home, Projects or MCP; clicked again, it folds, and again unfolds', async () => {
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    await open();
    // Home has no entry of its own: the page's name leads there, and the sessions are under the projects and rooms.
    expect(kids()).toBeUndefined();
    expect(box.querySelector('.manager-nav [aria-label="Home"]')).toBeNull();
    expect(button('Home', box.querySelector('.manager-head')!)!.getAttribute('aria-current')).toBe('true');
    expect(box.querySelector('section[aria-label="Current"]')!.textContent).toContain('Nothing open: start one from the box on Home, with New session.');
    await act(async () => button('Docs cleanup')!.click());
    expect(kids()).toBe('Sessions of Docs cleanup');
    expect(button('Docs cleanup')!.getAttribute('aria-expanded')).toBe('true');
    await act(async () => button('Docs cleanup')!.click()); // picked already: folds
    expect(kids()).toBeUndefined();
    await act(async () => button('Docs cleanup')!.click());
    expect(kids()).toBe('Sessions of Docs cleanup');
    await act(async () => button('Home')!.click());
    expect(box.querySelector('.project-page')).toBeNull();
  });

  it('Current, over the projects, lists the sessions open in the page and folds; a done one not touched for two hours is in the History', async () => {
    await saveConversation({ id: 'recent', createdAt: 1, updatedAt: Date.now(), history: [{ role: 'user', parts: [{ type: 'text', text: 'Track the parcel' }] }] });
    await saveConversation({ id: 'old', createdAt: 1, updatedAt: Date.now() - 3 * 60 * 60 * 1000, history: [{ role: 'user', parts: [{ type: 'text', text: 'Compare the laptops' }] }] });
    storage.local.data.managerRows = [
      { key: 'a', tabId: 1, conversationId: 'recent', title: 'Track the parcel', agentName: 'Browser' },
      { key: 'b', tabId: 2, conversationId: 'old', title: 'Compare the laptops', agentName: 'Browser' },
    ];
    await open();
    await settle();
    const current = () => box.querySelector<HTMLElement>('section[aria-label="Current"]')!;
    const sections = [...box.querySelectorAll('.manager-list > section')].map((e) => e.getAttribute('aria-label'));
    expect(sections).toEqual(['Current', 'Projects', 'Rooms']);
    expect(current().querySelector('.side-sessions-filter')).toBeNull(); // no filter: that is the History's
    expect([...current().querySelectorAll('.session-title')].map((e) => e.textContent)).toEqual(['Track the parcel']);
    expect(current().querySelector('.side-current-count')!.textContent).toBe('1');
    // The old one left by itself: it is in the History, saved, and no longer among the rows kept.
    await unfoldHistory();
    const history = box.querySelector<HTMLElement>('section[aria-label="History"]')!;
    expect([...history.querySelectorAll('.session-title')].map((e) => e.textContent)).toEqual(['Compare the laptops']);
    expect(history.querySelector<HTMLElement>('.session-main')!.title).toContain('Saved');
    // Folded, as the projects fold; kept.
    await act(async () => current().querySelector<HTMLButtonElement>('.manager-section-fold')!.click());
    expect(current().querySelector('.session-title')).toBeNull();
    expect(current().querySelector('.manager-section-fold')!.getAttribute('aria-expanded')).toBe('false');
    expect(JSON.parse(localStorage.getItem('manager:sections')!)).toMatchObject({ current: false });
  });

  it("the History's filter, under the rooms: which ones, of which agent, and the oldest first; kept", async () => {
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    await saveConversation({ id: 'a', createdAt: 1, updatedAt: 2, agent: 'Writer', history: [{ role: 'user', parts: [{ type: 'text', text: 'Fix the links' }] }] });
    await saveConversation({ id: 'b', createdAt: 3, updatedAt: 4, agent: 'Browser', projectId: 'p1', history: [{ role: 'user', parts: [{ type: 'text', text: 'Rename the pages' }] }] });
    await saveConversation({ id: 'c', createdAt: 5, updatedAt: 6, agent: 'Browser', history: [{ role: 'user', parts: [{ type: 'text', text: 'Read the news' }] }] });
    await open();
    await unfoldHistory();
    const titles = () => rows().map((r) => r.querySelector('.session-title')!.textContent);
    const pick = async (name: string) => {
      if (!box.querySelector('.side-sessions-menu')) await act(async () => box.querySelector<HTMLButtonElement>('.side-sessions-filter')!.click()); // it stays open
      await act(async () => [...box.querySelectorAll<HTMLButtonElement>('.side-sessions-menu [role="menuitemradio"]')].find((b) => b.textContent === name)!.click());
    };
    expect(titles()).toEqual(['Read the news', 'Fix the links']); // as left: those of no project or room
    expect(box.querySelector('.session-history-bar .side-sessions-filter')).not.toBeNull(); // on the History's head
    await pick('All');
    expect(titles()).toEqual(['Read the news', 'Rename the pages', 'Fix the links']);
    await pick('Projects');
    expect(titles()).toEqual(['Rename the pages']);
    await pick('All');
    await pick('Browser');
    expect(titles()).toEqual(['Read the news', 'Rename the pages']);
    await pick('Oldest first');
    expect(titles()).toEqual(['Rename the pages', 'Read the news']);
    expect(JSON.parse(localStorage.getItem('manager:list-filter')!)).toEqual({ kind: 'all', agent: 'Browser', oldest: true });
  });

  it("Search, under New session: a box over the page that finds sessions and projects, and opens what is picked", async () => {
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    await saveConversation({ id: 'a', createdAt: 1, updatedAt: 2, history: [{ role: 'user', parts: [{ type: 'text', text: 'Fix the links' }] }] });
    await open();
    await settle();
    await act(async () => button('Search', box.querySelector('.manager-nav')!)!.click());
    const palette = () => box.ownerDocument.querySelector<HTMLElement>('.search-palette');
    const options = () => [...palette()!.querySelectorAll<HTMLElement>('[role="option"]')].map((o) => o.querySelector('.search-palette-title')!.textContent);
    expect(palette()!.getAttribute('aria-label')).toBe('Search');
    expect(options()).toEqual(['Fix the links']); // nothing typed: the latest
    await act(async () => typeInto(palette()!.querySelector('input')!, 'docs'));
    expect(options()).toEqual(['Docs cleanup']);
    await act(async () => button('Sessions', palette()!)!.click());
    expect(palette()!.textContent).toContain('Nothing matches.');
    await act(async () => button('All', palette()!)!.click());
    await act(async () => palette()!.querySelector<HTMLElement>('[role="option"]')!.click());
    expect(palette()).toBeNull();
    expect(button('Docs cleanup')!.getAttribute('aria-current')).toBe('true');
    expect(box.querySelector('.project-page h1')!.textContent).toBe('Docs cleanup');
    // An agent, in its tab: picked, a session of no project starts with it.
    await agentStore.save({ ...newAgentProfile(), id: 'writer', name: 'Writer' });
    await settle();
    await act(async () => button('Search', box.querySelector('.manager-nav')!)!.click());
    await act(async () => button('Agents', palette()!)!.click());
    expect(options()).toContain('Writer');
    await act(async () => [...palette()!.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent!.includes('Writer'))!.click());
    await settle();
    const url = new URL(frames().at(-1)!.src, location.href).searchParams;
    expect([url.get('agent'), url.get('project'), url.get('tab')]).toEqual(['writer', null, null]);
  });

  it('MCP, in the sidebar: a card per server set in Settings, each on or off, its last connection and its tools', async () => {
    const { loadSettings, saveSettings } = await import('../src/storage/settings');
    const server = (id: string, name: string, enabled: boolean) => ({ id, name, url: `https://${name}.example.com/mcp`, headers: {}, enabled });
    await saveSettings({ ...(await loadSettings()), mcpServers: [server('s1', 'files', true), server('s2', 'notes', true), server('s3', 'old', false)] });
    storage.session.data.mcpLogs = [
      { at: Date.now(), server: 'files', kind: 'connect', ok: true, detail: '2 tools', tools: ['read_file', 'list_dir'] },
      { at: Date.now(), server: 'notes', kind: 'connect', ok: false, detail: 'Unauthorized (401)' },
    ];
    await open();
    await act(async () => button('MCP')!.click());
    await settle();
    expect(localStorage.getItem('manager:page')).toBe('mcp');
    expect(button('MCP')!.getAttribute('aria-current')).toBe('true');
    expect(box.querySelector('[aria-label="Home shows"]')).toBeNull(); // a page of its own, not a view of Home's
    const page = box.querySelector<HTMLElement>('section[aria-label="MCP servers"]')!;
    expect(page.querySelector('.overview-working-count')!.textContent).toBe('2 of 3 on');
    const of = (name: string) => page.querySelector<HTMLElement>(`li[aria-label="${name}"]`)!;
    expect(of('files').textContent).toContain('2 tools');
    expect([...of('files').querySelectorAll('.mcp-page-chips code')].map((c) => c.textContent)).toEqual(['read_file', 'list_dir']);
    expect(of('notes').textContent).toContain('Unauthorized (401)');
    expect(of('old').classList.contains('off')).toBe(true);
    expect(of('old').textContent).toContain('Off');
  });

  it('Projects, in the sidebar: every project, active or not; the sidebar lists only the active ones', async () => {
    storage.local.data.projects = [
      { id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 },
      { id: 'p2', name: 'Old garden', mark: 'G', color: '#0ea5e9', keepCount: 10, createdAt: 2, inactive: true },
    ];
    await open();
    const section = () => box.querySelector<HTMLElement>('.manager-list section[aria-label="Projects"]')!;
    expect(button('Docs cleanup', section())).toBeDefined();
    expect(button('Old garden', section())).toBeUndefined();
    await act(async () => button('Projects')!.click());
    expect(localStorage.getItem('manager:page')).toBe('projects');
    const group = (name: string) => box.querySelector<HTMLElement>(`.manager-projects-page section[aria-label="${name}"]`)!;
    expect([...group('Active').querySelectorAll('li')].map((l) => l.getAttribute('aria-label'))).toEqual(['Docs cleanup']);
    expect([...group('Not active').querySelectorAll('li')].map((l) => l.getAttribute('aria-label'))).toEqual(['Old garden']);
    // Made active: stored so, and listed in the sidebar; made not active again: the flag goes, nothing else.
    await act(async () => button('Make active', group('Not active'))!.click());
    await settle();
    expect((storage.local.data.projects as { inactive?: boolean }[])[1]!.inactive).toBeUndefined();
    expect(button('Old garden', section())).toBeDefined();
    await act(async () => button('Make not active', box.querySelector<HTMLElement>('li[aria-label="Docs cleanup"]')!)!.click());
    await settle();
    expect(storage.local.data.projects).toMatchObject([{ id: 'p1', name: 'Docs cleanup', inactive: true }, { id: 'p2' }]);
    expect(button('Docs cleanup', section())).toBeUndefined();
    // Opened from its card: on Home's view, picked, and in the sidebar while it is open.
    await act(async () => button('Docs cleanup', group('Not active'))!.click());
    expect(box.querySelector('.project-page h1')!.textContent).toBe('Docs cleanup');
    expect(button('Docs cleanup', section())!.getAttribute('aria-current')).toBe('true');
  });

  it('MCP with no server set: says where to add one', async () => {
    await open();
    await act(async () => button('MCP')!.click());
    expect(box.querySelector('.manager-mcp-page')!.textContent).toContain('No MCP server yet. Add one in Settings → MCP servers');
  });

  it("a project's default agent: chosen in its form, a session started in it begins with it", async () => {
    await agentStore.save({ ...newAgentProfile(), id: 'writer', name: 'Writer' });
    storage.local.data.projects = [{ id: 'p1', name: 'Docs cleanup', mark: 'D', color: '#22c55e', keepCount: 10, createdAt: 1 }];
    await open();
    await act(async () => button('Docs cleanup')!.click());
    await act(async () => button('Edit the project')!.click());
    const agent = box.querySelector<HTMLSelectElement>('.project-form select')!;
    expect([...agent.options].map((o) => o.textContent)).toContain('Writer');
    expect(agent.value).toBe('browser');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(agent, 'writer');
      agent.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => button('Save')!.click());
    await settle();
    expect((storage.local.data.projects as { agentId?: string }[])[0]!.agentId).toBe('writer');
    await startInProject('Tidy the index');
    expect(new URL(frames()[0]!.src, location.href).searchParams.get('agent')).toBe('writer');
    // The folded sidebar keeps its own New session: Home's box, of no project, whichever is picked.
    await act(async () => button('Hide the sidebar')!.click());
    await act(async () => button('New session', box.querySelector('.manager-rail')!)!.click());
    await settle();
    expect(frames()).toHaveLength(1);
    expect(homeText()).not.toBeNull();
    expect(box.querySelector('.project-page')).toBeNull();
  });

  it("a project's page opened from another's starts with its own agent, its box empty", async () => {
    await agentStore.save({ ...newAgentProfile(), id: 'writer', name: 'Writer' });
    const project = (id: string, name: string) => ({ id, name, mark: name[0], color: '#22c55e', keepCount: 10, createdAt: 1 });
    storage.local.data.projects = [{ ...project('p1', 'Docs cleanup'), agentId: 'writer' }, project('p2', 'Billing')];
    await open();
    await act(async () => button('Docs cleanup')!.click());
    const agent = () => box.querySelector<HTMLSelectElement>('.project-page select[aria-label="Its agent"]')!.value;
    expect(agent()).toBe('writer');
    await act(async () => typeInto(box.querySelector<HTMLTextAreaElement>('.start-box textarea')!, 'For the docs'));
    await act(async () => button('Billing')!.click());
    expect(box.querySelector('.project-page h1')!.textContent).toBe('Billing');
    expect(agent()).toBe('browser');
    expect(box.querySelector<HTMLTextAreaElement>('.start-box textarea')!.value).toBe('');
  });
});
