// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';

// The bar over the box you write in, in a chat of the Agents Panel: it says the chat's project and chooses another.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const frame = { project: 'p1' as string | undefined, manager: true };
vi.mock('../src/ui/floating-frame', () => ({
  FLOATING: false,
  get MANAGER() {
    return frame.manager;
  },
  get MANAGER_PROJECT() {
    return frame.project;
  },
  MANAGER_CHILD: false,
  FULL: false,
  PREVIEW: false,
}));
const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: { ...fakeBrowser(storage), runtime: { getURL: (path: string) => `chrome-extension://teseo${path}` } } }));

const { PageBar } = await import('../src/entrypoints/sidepanel/PageBar');
const { chatProject } = await import('../src/entrypoints/sidepanel/chat-project');
const { MANAGER_IN_PROJECT } = await import('../src/manager/protocol');

// The bar, showing that conversation; `show`: the same bar with another.
async function bar(conversationId = 'c'): Promise<HTMLElement & { show: (conversationId: string) => Promise<void> }> {
  const box = document.createElement('div');
  const root = createRoot(box);
  const page = { tabId: 1, url: 'https://shop.example.com/', title: 'Shop', access: 'ok' } as never;
  const show = async (id: string) => {
    await act(async () => root.render(createElement(PageBar, { page, conversationId: id, selection: null, children: null })));
    await act(async () => new Promise((r) => setTimeout(r, 10)));
  };
  await show(conversationId);
  return Object.assign(box, { show });
}

beforeEach(() => {
  storage.reset();
  frame.project = 'p1';
  frame.manager = true;
  storage.local.data.projects = [{ id: 'p1', name: 'Socks shop', mark: 'S', color: '#22c55e', keepCount: 10, description: 'The shop of socks', createdAt: 1 },
    { id: 'p2', name: 'Hats', mark: 'H', color: '#3b82f6', keepCount: 10, createdAt: 2 }];
});

describe('the page bar of a chat in the Agents Panel', () => {
  it('says its project beside the page, with what the project is about', async () => {
    const picker = (await bar()).querySelector('.project-picker')!;
    const button = picker.querySelector('button')!;
    expect(button.textContent).toBe('S Socks shop');
    expect(button.getAttribute('title')).toBe('This conversation is of the project "Socks shop": The shop of socks. Choose another project');
    expect(picker.previousElementSibling!.textContent).toBe('shop.example.com');
  });

  it('a chat of no project, or of one deleted since, says so; with no project made, nothing', async () => {
    frame.project = undefined;
    expect((await bar()).querySelector('.project-picker button')!.textContent).toBe('No project');
    frame.project = 'gone';
    expect((await bar()).querySelector('.project-picker button')!.textContent).toBe('No project');
    storage.local.data.projects = [];
    expect((await bar()).querySelector('.project-chip')).toBeNull();
  });

  it('another project, or none, is chosen there: the chat is of it from then on and the page is told', async () => {
    frame.project = undefined;
    const told: unknown[] = [];
    const post = vi.spyOn(window.parent, 'postMessage').mockImplementation((m: unknown) => void told.push(m));
    const box = await bar();
    const pick = async (name: string) => {
      await act(async () => box.querySelector<HTMLButtonElement>('.project-picker button')!.click());
      await act(async () => [...box.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find((b) => b.textContent!.includes(name))!.click());
    };
    await pick('Hats');
    expect(box.querySelector('.project-picker button')!.textContent).toBe('H Hats');
    expect(chatProject()).toBe('p2');
    await pick('No project');
    expect(chatProject()).toBeUndefined();
    expect(told).toEqual([{ type: MANAGER_IN_PROJECT, projectId: 'p2' }, { type: MANAGER_IN_PROJECT }]);
    post.mockRestore();
  });

  it('the side panel too: a saved conversation brings its project, one chosen moves it, a new one has none', async () => {
    frame.manager = false;
    frame.project = undefined;
    const { saveConversation, listConversations } = await import('../src/history/store');
    await saveConversation({ id: 'saved', createdAt: 1, updatedAt: 1, projectId: 'p1', history: [{ role: 'user', parts: [{ type: 'text', text: 'Any socks?' }] }] });
    const box = await bar('saved');
    const button = () => box.querySelector<HTMLButtonElement>('.project-picker button')!;
    expect(button().textContent).toBe('S Socks shop');
    await act(async () => button().click());
    await act(async () => [...box.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find((b) => b.textContent!.includes('Hats'))!.click());
    await act(async () => new Promise((r) => setTimeout(r, 10)));
    expect((await listConversations())[0]!.projectId).toBe('p2');
    expect(button().textContent).toBe('H Hats');
    // A new conversation after it: of no project.
    await box.show('new');
    expect(button().textContent).toBe('No project');
    expect(chatProject()).toBeUndefined();
    // And back to the saved one: its own again.
    await box.show('saved');
    expect(button().textContent).toBe('H Hats');
  });

  it('moved on its row, the chat is told and says the new one', async () => {
    const box = await bar();
    const shown = () => box.querySelector('.project-picker button')!.textContent;
    const told = (data: object, origin = location.origin) => act(async () => window.dispatchEvent(new MessageEvent('message', { data: { type: MANAGER_IN_PROJECT, ...data }, origin, source: window.parent })));
    // Each one differs from the one before it, whatever project the tests above left chosen.
    await told({ projectId: 'p1' });
    expect(shown()).toBe('S Socks shop');
    await told({ projectId: 'p2' });
    expect(shown()).toBe('H Hats');
    await told({}, 'https://other.example.com');
    expect(chatProject()).toBe('p2'); // only the panel's page is heard
    await told({});
    expect(shown()).toBe('No project');
    expect(chatProject()).toBeUndefined();
  });
});
