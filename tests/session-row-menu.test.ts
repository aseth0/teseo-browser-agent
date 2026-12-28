// @vitest-environment jsdom
// A sidebar row's ⋯ menu (manager/SessionList, `side`): what applies to the row as named items, Delete armed by
// a first click as the big lists' trash is. The big lists keep their buttons.
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

async function show(side: boolean) {
  const onDelete = vi.fn();
  const onMove = vi.fn();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(h(SessionList, {
    sessions: [saved], query: '', plain: { empty: 'None' }, marked: false, now: 3, projects: [project], side,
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
    expect(items).toEqual(['Move to a project', 'Delete']); // saved, not open here: no tab, no Close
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
