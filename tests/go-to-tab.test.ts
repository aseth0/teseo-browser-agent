// @vitest-environment jsdom
// The "Go to its tab" buttons of the Agents Panel (manager/GoToTabs) on the cards and in the sidebar, and which
// tabs there are to go to (manager/useOpenTabs).
import { act, createElement as h, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeStorage } from './fakes/browser';
import { buttonNamed, pageBrowser, pageGlobals, settle } from './fakes/panel';
import type { Session } from '../src/manager/sessions';

pageGlobals();
const fake = pageBrowser(fakeStorage(), { tabs: [{ id: 5, windowId: 2, url: 'https://a.example.com/' }, { id: 6, windowId: 2, url: 'https://b.example.com/' }, { id: 9, windowId: 2, url: 'chrome-extension://extension-id/manager.html' }] });
const { tabs } = fake.browser as unknown as { tabs: { update: unknown; getCurrent: () => Promise<unknown>; onRemoved: { emit: (id: number) => void } } };
vi.mock('wxt/browser', () => ({ browser: fake.browser }));
const { Overview } = await import('../src/entrypoints/manager/Overview');
const { SessionList } = await import('../src/entrypoints/manager/SessionList');
const { useOpenTabs } = await import('../src/entrypoints/manager/useOpenTabs');
const { SettingsContext } = await import('../src/ui/settings-context');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
async function render(el: ReactElement) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(el));
  await settle();
}
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

// Saved, with no row: its tasks run on.
const saved = (goTo?: Session['goTo']): Session => ({ id: 'c', conversationId: 'c', title: 'Watch the prices', agent: 'Browser', state: 'script', pinned: false, at: 1, children: [], watches: [], scripts: [], ...(goTo && { goTo }) });
const home = (s: Session) =>
  h(SettingsContext.Provider, { value: { settings: { providers: [] }, update: () => {}, save: async () => {} } as never },
    h(Overview, { sessions: [s], now: 3, agents: [], profiles: [], projects: [], onStart: () => {}, cards: {}, onAnswer: () => {}, rooms: [], boards: {}, onRoom: () => {}, onOpen: () => {} }));
const card = () => host.querySelector<HTMLElement>('.overview-card')!;

it('a card goes to the tab of its task, though its session has no row', async () => {
  await render(home(saved([{ tabId: 5 }])));
  await act(async () => buttonNamed(card(), 'Go to its tab')!.click());
  await settle();
  expect(tabs.update).toHaveBeenCalledWith(5, { active: true });
});

it('a card has a button for each of several tasks, and none with no tab to go to', async () => {
  await render(home(saved([{ tabId: 5, of: 'jobs.run' }, { tabId: 6, of: 'orders.review' }])));
  expect([...card().querySelectorAll('.overview-actions button')].map((b) => b.textContent!.trim())).toEqual(['Open', 'Go to the tab of jobs.run', 'Go to the tab of orders.review']);
  await act(async () => root.render(home(saved())));
  expect([...card().querySelectorAll('.overview-actions button')].map((b) => b.textContent!.trim())).toEqual(['Open']);
});

it("the History's rows have them too", async () => {
  const list = (s: Session) => h(SessionList, { sessions: [s], query: '', only: 'history', now: 3, projects: [], onOpen: () => {}, onRemove: () => {}, onMove: () => {}, onDelete: () => {} } as never);
  await render(list(saved([{ tabId: 5 }])));
  expect(buttonNamed(host, 'Go to its tab')).toBeDefined();
  await act(async () => root.render(list(saved())));
  expect(buttonNamed(host, 'Go to its tab')).toBeUndefined();
});

it("knows the tabs open, but this page's own, as they open and close", async () => {
  let open: ReadonlySet<number> | undefined;
  const Probe = () => ((open = useOpenTabs()), null);
  tabs.getCurrent = async () => ({ id: 9 });
  await render(h(Probe));
  expect([...open!]).toEqual([5, 6]);
  fake.tabs.splice(0, 1);
  await act(async () => void tabs.onRemoved.emit(5));
  await settle();
  expect([...open!]).toEqual([6]);
});
