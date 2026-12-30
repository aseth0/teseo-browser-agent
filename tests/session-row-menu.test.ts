// @vitest-environment jsdom
// A sidebar row's ⋯ menu (manager/SessionList, `side`): what applies to the row as named items, Delete armed by
// a first click as the big lists' trash is. The big lists keep their buttons.
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
const markRead = vi.fn(async (_id: string) => undefined);
const markUnread = vi.fn(async (_id: string) => undefined);
vi.mock('../src/history/read-marks', async (real) => ({ ...(await real<object>()), markRead: (id: string) => markRead(id), markUnread: (id: string) => markUnread(id) }));
const renameConversation = vi.fn(async (_id: string, _title: string) => undefined);
vi.mock('../src/history/store', async (real) => ({ ...(await real<object>()), renameConversation: (id: string, title: string) => renameConversation(id, title) }));
import { SessionList } from '../src/entrypoints/manager/SessionList';
import type { Session } from '../src/manager/sessions';
import type { ConversationMeta } from '../src/history/store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const saved: Session = {
  id: 'c1', conversationId: 'c1', conversation: { id: 'c1', title: 'Plan the trip', createdAt: 1, updatedAt: 2 } as unknown as ConversationMeta,
  title: 'Plan the trip', agent: 'Browser', state: 'saved', pinned: false, at: 2, children: [], watches: [], scripts: [],
};
const project = { id: 'p1', name: 'Travel', mark: 'T', color: '#22c55e', keepCount: 10, createdAt: 1 };

async function show(side: boolean, session = saved) {
  const onDelete = vi.fn();
  const onMove = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(h(SessionList, {
    sessions: [session], query: '', plain: { empty: 'None' }, marked: false, now: 3, projects: [project], side,
    onOpen: () => {}, onRemove: () => {}, onMove, onDelete,
  })));
  return { onDelete, onMove };
}
const named = (name: string) => [...host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)!;
const click = (el: Element) => act(async () => void (el as HTMLElement).click());
const key = (el: Element, k: string) => act(async () => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));

describe("a sidebar row's ⋯ menu", () => {
  it('lists what applies, as named items, and its second line shows at rest', async () => {
    await show(true);
    expect(host.querySelector('.session-sub')!.textContent).toContain('Browser');
    await click(named('Actions for Plan the trip'));
    const items = [...host.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent!.trim());
    expect(items).toEqual(['Rename', 'Move to a project', 'Mark as unread', 'Delete']); // saved, not open here: no tab, no Close
  });

  it('moves to a project from its list, with No project', async () => {
    const { onMove } = await show(true);
    await click(named('Actions for Plan the trip'));
    await click(named('Move to a project'));
    const menu = host.querySelector('[role="menu"]')!;
    expect(menu.getAttribute('aria-label')).toBe('Move to');
    expect([...menu.querySelectorAll('[role="menuitemradio"]')].map((b) => b.textContent!.trim())).toEqual(['T Travel', 'No project']);
    expect(document.activeElement).toBe(menu.querySelector('[role="menuitemradio"]'));
    await click(menu.querySelector('[role="menuitemradio"]')!);
    expect(onMove).toHaveBeenCalledWith(saved, 'p1');
    expect(host.querySelector('[role="menu"]')).toBeNull();
  });

  it('Delete: the first click arms it, saying what deleting does; leaving it or Escape puts it back; the second deletes', async () => {
    const { onDelete } = await show(true);
    await click(named('Actions for Plan the trip'));
    await click(named('Delete Plan the trip'));
    const armed = named('Confirm: delete Plan the trip');
    expect(armed.classList).toContain('armed');
    expect(armed.textContent).toBe('Delete this session? Click again to delete.');
    expect(host.querySelector('[role="group"]')!.getAttribute('aria-label')).toBe('Delete this session?');
    expect(onDelete).not.toHaveBeenCalled();
    // Escape disarms it and leaves the menu open.
    await key(armed, 'Escape');
    expect(named('Delete Plan the trip').classList).not.toContain('armed');
    expect(host.querySelector('[role="menu"]')).not.toBeNull();
    // The pointer leaving it, too.
    await click(named('Delete Plan the trip'));
    await act(async () => void named('Confirm: delete Plan the trip').dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })));
    expect(named('Delete Plan the trip')).toBeDefined();
    // Armed again, the second click deletes and closes the menu.
    await click(named('Delete Plan the trip'));
    await click(named('Confirm: delete Plan the trip'));
    expect(onDelete).toHaveBeenCalledWith(saved);
    expect(host.querySelector('[role="menu"]')).toBeNull();
  });

  it('closing the menu disarms Delete', async () => {
    await show(true);
    await click(named('Actions for Plan the trip'));
    await click(named('Delete Plan the trip'));
    await key(document.body, 'Escape'); // the menu's, not the item's
    await click(named('Actions for Plan the trip'));
    expect(named('Delete Plan the trip').classList).not.toContain('armed');
  });

  it('the big lists keep their row: one line at rest, its buttons, no ⋯', async () => {
    await show(false);
    expect(host.querySelector('.session-sub')).toBeNull();
    expect(host.querySelector('.session-more')).toBeNull();
    expect(named('Move to a project')).toBeDefined();
    expect(named('Delete Plan the trip').classList).toContain('session-trash');
  });
});

describe('renaming a session in its row', () => {
  const input = () => host.querySelector<HTMLInputElement>('input[aria-label="New title"]');
  const begin = async (side = true, session = saved) => {
    renameConversation.mockClear();
    await show(side, session);
    if (side) await click(named('Actions for Plan the trip'));
    await click(named(side ? 'Rename' : 'Rename Plan the trip'));
  };
  const type = (v: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input()!, v);
    input()!.dispatchEvent(new Event('input', { bubbles: true }));
  });

  it('the title turns into a field with it selected; Enter saves it once', async () => {
    await begin();
    expect(document.activeElement).toBe(input());
    expect([input()!.value, input()!.selectionStart, input()!.selectionEnd]).toEqual(['Plan the trip', 0, 13]);
    expect(host.querySelector('[role="menu"]')).toBeNull();
    await type('Lisbon in May');
    await key(input()!, 'Enter');
    expect(renameConversation).toHaveBeenCalledExactlyOnceWith('c1', 'Lisbon in May');
    expect(input()).toBeNull();
  });

  it('leaving the field saves too, empty included (back to the automatic title); Escape does not', async () => {
    await begin();
    await type('');
    await act(async () => input()!.blur());
    expect(renameConversation).toHaveBeenCalledExactlyOnceWith('c1', '');
    act(() => root.unmount());
    await begin();
    await type('Lisbon');
    await key(input()!, 'Escape');
    expect(input()).toBeNull();
    expect(renameConversation).not.toHaveBeenCalled();
  });

  it('left as it was, nothing is saved: the automatic title stays automatic', async () => {
    await begin();
    await act(async () => input()!.blur());
    expect(input()).toBeNull();
    expect(renameConversation).not.toHaveBeenCalled();
  });

  it("what is typed stays when the row moves to another group (its turn ended meanwhile)", async () => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    const row = { key: 'c1', conversationId: 'c1' };
    const draw = (state: Session['state']) => act(async () => root.render(h(SessionList, {
      sessions: [{ ...saved, row, state }], query: '', marked: false, now: 3, projects: [], side: true, onOpen: () => {}, onRemove: () => {}, onMove: () => {}, onDelete: () => {},
    })));
    await draw('working');
    await click(named('Actions for Plan the trip'));
    await click(named('Rename'));
    await type('Lisb');
    await draw('done');
    expect(input()!.value).toBe('Lisb');
  });

  it("is a button on the History's page; none for a session not saved", async () => {
    await begin(false);
    expect(input()).not.toBeNull();
    act(() => root.unmount());
    await show(true, { ...saved, conversation: undefined, goTo: [{ tabId: 1 }] });
    await click(named('Actions for Plan the trip'));
    expect(named('Rename')).toBeUndefined();
  });
});

describe('an unread session', () => {
  const unread: Session = { ...saved, state: 'stopped', unread: { text: 'The watch ended: time is up', failed: false } };
  it('has a dot, its state and one line of what happened, in the sidebar and in the History', async () => {
    for (const side of [true, false]) {
      await show(side, unread);
      const item = host.querySelector('.session-item')!;
      expect(item.classList.contains('unread')).toBe(true);
      expect(item.querySelector('.session-dot.unread')!.getAttribute('aria-label')).toBe('Unread');
      expect(item.querySelector('.session-sub')!.textContent).toBe('Browser · Finished · unread');
      expect(item.querySelector('.session-news')!.textContent).toBe('The watch ended: time is up');
      if (side) act(() => root.unmount());
    }
  });

  it('that failed says Failed; at work again, what it does now', async () => {
    await show(true, { ...unread, unread: { failed: true } });
    expect(host.querySelector('.session-sub')!.textContent).toBe('Browser · Failed');
    expect(host.querySelector('.session-news')).toBeNull();
    act(() => root.unmount());
    await show(true, { ...unread, state: 'watching' });
    expect(host.querySelector('.session-sub')!.textContent).toBe('Browser · Watching a tab');
  });

  it('is marked read, and a read one unread, from its ⋯ menu', async () => {
    await show(true, unread);
    await click(named('Actions for Plan the trip'));
    await click(named('Mark as read'));
    expect(markRead).toHaveBeenCalledExactlyOnceWith('c1');
    expect(host.querySelector('[role="menu"]')).toBeNull();
    act(() => root.unmount());
    await show(true);
    await click(named('Actions for Plan the trip'));
    await click(named('Mark as unread'));
    expect(markUnread).toHaveBeenCalledExactlyOnceWith('c1');
  });
});
