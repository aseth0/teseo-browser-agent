// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Holder } from '../src/history/held';
import { fakeStorage } from './fakes/browser';
import { buttonNamed, pageBrowser, pageGlobals, settle } from './fakes/panel';

// The empty chat's third tab: the recent sessions, those that open here and those open in another chat, with
// where each is and a button that goes there.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
pageGlobals();
const storage = fakeStorage();
const fake = pageBrowser(storage, {
  tabs: [
    { id: 4, windowId: 1, url: 'https://docs.example.com/', title: 'Release notes', active: true },
    { id: 7, windowId: 2, url: 'https://billing.test/', title: 'Invoices', active: true },
  ],
});
const faked = fake.browser as unknown as { windows: object; tabs: object };
Object.assign(faked.windows, { getCurrent: async () => ({ id: 1 }) });
Object.assign(faked.tabs, { query: async ({ windowId }: { windowId?: number }) => fake.tabs.filter((t) => t.windowId === windowId) });
vi.mock('wxt/browser', () => ({ browser: fake.browser }));
let held = new Map<string, Holder>();
vi.mock('../src/history/held', async (real) => ({ ...(await real<object>()), heldConversations: async () => held }));

const { CHAT_SHOWING, SHOW_OPEN_CHAT } = await import('../src/core/protocol');
const { MentionsHelp } = await import('../src/entrypoints/sidepanel/MentionsHelp');
const { SettingsContext } = await import('../src/ui/settings-context');
const { whereText } = await import('../src/ui/useWhereOpen');

const places: Record<string, object> = {};
let goes = true;
const HOUR = 3_600_000;
const noon = new Date().setHours(12, 0, 0, 0);
const meta = (id: string, more: object = {}) => ({ id, title: `Session ${id}`, createdAt: noon, updatedAt: noon, turns: 1, agent: 'Browser', site: 'shop.example.com', ...more });
const save = (...list: object[]) => void (storage.local.data.convIndex = list);

let root: Root;
let box: HTMLElement;
const onOpen = vi.fn(async (_id: string) => undefined);
async function show(props: object = { onOpenRecent: onOpen }) {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  const help = createElement(MentionsHelp, { tools: [], disabledTools: [], agent: 'Browser', currentId: 'mine', onInsert: () => undefined, ...props } as never);
  await act(async () => root.render(createElement(SettingsContext.Provider, { value: { settings: { providers: [], history: {} }, update: () => undefined } as never }, help)));
  await settle(20);
}
const text = () => box.textContent!;
const section = (name: string) => box.querySelector<HTMLElement>(`section[aria-label="${name}"]`);

beforeEach(() => {
  storage.reset();
  localStorage.clear();
  localStorage.setItem('mentionsView', 'recent');
  held = new Map();
  goes = true;
  for (const k of Object.keys(places)) delete places[k];
  fake.sendMessage.mockReset();
  fake.sendMessage.mockImplementation(async (m) => {
    const { type, conversationId } = m as { type: string; conversationId: string };
    return type === CHAT_SHOWING ? places[conversationId] : type === SHOW_OPEN_CHAT ? { shown: goes } : undefined;
  });
  onOpen.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

describe('the recent sessions of an empty chat', () => {
  it('lists them, and a click opens one here', async () => {
    save(meta('a'), meta('b', { origin: 'manager', site: undefined, agent: 'Research Bot' }), meta('mine'));
    await show();
    expect(text()).toContain('Today · 2 sessions');
    expect(section('Pick up where you left off')!.textContent).toContain('Research Bot · Agents Panel');
    expect(section('Open somewhere else now')).toBeNull();
    await act(async () => section('Pick up where you left off')!.querySelector('button')!.click());
    expect(onOpen).toHaveBeenCalledWith('a');
  });

  it('says where each one open in another chat is, and goes there', async () => {
    save(meta('panel'), meta('tab'), meta('window'), meta('silent'), meta('free'));
    held = new Map<string, Holder>([['panel', 'manager'], ['tab', 'floating'], ['window', 'chat'], ['silent', 'chat']]);
    places.tab = { tabId: 4, sidePanel: true };
    places.window = { windowId: 2, sidePanel: true };
    await show();
    const cards = [...section('Open somewhere else now')!.querySelectorAll('.recent-where')].map((e) => e.textContent);
    expect(cards).toEqual(['In the Agents Panel', 'In the chat of the tab “Release notes”', "In another window's side panel, at “Invoices”", 'In another chat']);
    expect(section('Pick up where you left off')!.querySelectorAll('button')).toHaveLength(1);
    await act(async () => buttonNamed(box, 'Go to Session tab')!.click());
    expect(fake.sendMessage).toHaveBeenCalledWith({ type: SHOW_OPEN_CHAT, conversationId: 'tab' });
    expect(box.querySelector('[role="alert"]')).toBeNull();
    goes = false;
    await act(async () => buttonNamed(box, 'Go to Session silent')!.click());
    expect(box.querySelector('[role="alert"]')!.textContent).toContain('did not answer');
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('shows six, then the rest', async () => {
    save(...Array.from({ length: 8 }, (_, i) => meta(`s${i}`, { updatedAt: noon - i })));
    await show();
    expect(box.querySelectorAll('.recent-row')).toHaveLength(6);
    await act(async () => buttonNamed(box, 'Show 2 more')!.click());
    expect(box.querySelectorAll('.recent-row')).toHaveLength(8);
  });

  it("with none today shows yesterday's, saying so; with none at all, that too", async () => {
    save(meta('y', { updatedAt: noon - 24 * HOUR }), meta('older', { updatedAt: noon - 72 * HOUR }));
    await show();
    expect(text()).toContain("No sessions today yet. These are yesterday's.");
    expect(box.querySelectorAll('.recent-row')).toHaveLength(1);
    act(() => root.unmount());
    box.remove();
    save();
    await show();
    expect(text()).toContain('No saved sessions yet.');
  });

  it('is remembered, and not offered where none can open', async () => {
    save(meta('a'));
    localStorage.clear();
    await show();
    expect(box.querySelector('[role="region"]')!.getAttribute('aria-label')).toBe('What you can mention');
    await act(async () => buttonNamed(box, 'Recent sessions')!.click());
    expect(box.querySelector('[role="region"]')!.getAttribute('aria-label')).toBe('Recent sessions');
    expect(localStorage.getItem('mentionsView')).toBe('recent');
    act(() => root.unmount());
    box.remove();
    await show({});
    expect(buttonNamed(box, 'Recent sessions')).toBeUndefined();
    expect(text()).toContain('What you can mention');
  });
});

it('names the other places', () => {
  expect(whereText({ in: 'window', here: true })).toBe("In this window's side panel");
  expect(whereText({ in: 'full' })).toBe('In the chat full screen, in a tab of its own');
  expect(whereText({ in: 'tab' })).toBe('In the chat of a tab');
});
