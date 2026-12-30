// @vitest-environment jsdom
// What needs you, one card at a time (manager/NeedsYou): on the Agents Panel's Home and on a project's page.
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from './fakes/browser';
import { buttonNamed, pageBrowser, pageGlobals, settle, typeInto } from './fakes/panel';
import type { Confirmation } from '../src/entrypoints/sidepanel/agent-state';
import type { Row } from '../src/manager/rows';
import type { Session, SessionState } from '../src/manager/sessions';
import type { RoomTask } from '../src/rooms/board';
import type { Room } from '../src/rooms/store';

pageGlobals();
const fake = pageBrowser(fakeStorage());
vi.mock('wxt/browser', () => ({ browser: fake.browser }));
const { NeedsYou, SETTLE_MS } = await import('../src/entrypoints/manager/NeedsYou');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let outside: HTMLButtonElement;
let root: Root;
const onAnswer = vi.fn();
const onOpen = vi.fn();
const onRoom = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  host = document.createElement('div');
  outside = document.createElement('button');
  document.body.append(outside, host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  outside.remove();
});

const session = (id: string, at: number, state: SessionState = 'waiting'): Session =>
  ({ id, row: { key: id } as Row, title: `Task ${id}`, agent: `Agent ${id}`, state, pinned: false, at, children: [], watches: [], scripts: [] });
const click = (id: string): Confirmation => ({ kind: 'action', id, tool: 'browser__click', summary: `Click ${id}`, host: 'shop.example.com' });
const code = (id: string): Confirmation => ({ kind: 'action', id, summary: `Run ${id}`, host: '', details: [{ label: 'Code', value: 'a()', code: true }] });
const question: Confirmation = { kind: 'user', id: 'q', request: { kind: 'ask', questions: [{ question: 'Which color?', type: 'text' }] } } as Confirmation;
const room = { id: 'r1', name: 'Team offsite', mark: 'T', color: '#22c55e', members: [], createdAt: 1 } as unknown as Room;
const blocked = { n: 4, title: 'Book the bus', agentName: 'Planner', state: 'blocked', reason: 'Needs the date', updatedAt: 1 } as unknown as RoomTask;

const show = (sessions: Session[], cards: Record<string, Confirmation[]> = {}, tasks: { room: Room; task: RoomTask }[] = []) =>
  act(async () => root.render(h(NeedsYou, { sessions, now: 10, cards, onAnswer, onOpen, tasks, onRoom })));
const section = () => host.querySelector<HTMLElement>('section[aria-label="Needs you"]');
const frame = () => host.querySelector<HTMLElement>('.needs-card')!;
const shown = () => host.querySelector<HTMLElement>('.needs-item:not([hidden])')!;
const title = () => shown().querySelector('.overview-title')!.textContent;
const count = () => host.querySelector('.needs-count')?.textContent;
const press = (el: Element, key: string, more: KeyboardEventInit = {}) => act(async () => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })));
const pressButton = (name: string) => act(async () => buttonNamed(host, name)!.click());
const a = session('a', 1);
const b = session('b', 2);
const two = { a: [click('a1')], b: [click('b1')] };

describe('one at a time', () => {
  it('shows nothing with nothing to show', async () => {
    await show([]);
    expect(section()).toBeNull();
  });
  it('shows a single one without counter, arrows or their keys', async () => {
    await show([a], two);
    expect(title()).toBe('Task a');
    expect(frame().textContent).toContain('Agent a');
    expect(count()).toBeUndefined();
    expect(buttonNamed(host, 'Next')).toBeUndefined();
    expect(host.querySelector('.needs-keys')!.textContent).toBe('In this card: A allow D deny');
  });
  it('counts several, and moves with the arrows, which stop at the ends', async () => {
    await show([session('f', 0, 'failed'), b, a], two);
    expect([title(), count()]).toEqual(['Task a', '1 of 3']);
    expect(buttonNamed(host, 'Previous')!.getAttribute('aria-disabled')).toBe('true');
    await pressButton('Next');
    expect([title(), count()]).toEqual(['Task b', '2 of 3']);
    await pressButton('Next');
    expect([title(), count(), frame().textContent!.includes('Failed')]).toEqual(['Task f', '3 of 3', true]);
    await pressButton('Next');
    expect(title()).toBe('Task f');
  });
  it("answers with the session's own card, and shows the next once it has gone", async () => {
    await show([a, b], two);
    await act(async () => shown().querySelector<HTMLElement>('[data-decide="allow"]')!.click());
    expect(onAnswer).toHaveBeenCalledWith('a', expect.objectContaining({ type: 'confirm-reply', id: 'a1', decision: 'allow' }));
    await show([b], two);
    expect([title(), count()]).toEqual(['Task b', undefined]);
  });
  it('keeps what was typed in a card while another is looked at', async () => {
    await show([a, b], { a: [code('a1')], b: two.b });
    await typeInto(shown().querySelector<HTMLInputElement>('.confirm-comment')!, 'only once');
    await pressButton('Next');
    await pressButton('Previous');
    expect(shown().querySelector<HTMLInputElement>('.confirm-comment')!.value).toBe('only once');
  });
  it("shows a room's blocked task, which opens its room", async () => {
    await show([], {}, [{ room, task: blocked }]);
    expect(shown().textContent).toContain('Needs the date');
    expect(frame().textContent).toContain('Planner · Team offsite');
    await pressButton('Open the room');
    expect(onRoom).toHaveBeenCalledWith(room);
  });
  it('offers Review for one that waits with no card, and Open for a failed one', async () => {
    await show([a]);
    await pressButton('Review');
    await show([session('a', 1, 'failed')]);
    await pressButton('Open');
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});

describe('the keys', () => {
  it('← and → move from anywhere on the page but a field, and leave the focus where it is', async () => {
    await show([a, b], two);
    outside.focus();
    await press(outside, 'ArrowRight');
    expect(title()).toBe('Task b');
    expect(document.activeElement).toBe(outside);
    await press(outside, 'ArrowLeft');
    expect(title()).toBe('Task a');
    const field = document.createElement('input');
    host.append(field);
    await press(field, 'ArrowRight');
    await press(outside, 'ArrowRight', { metaKey: true });
    expect(title()).toBe('Task a');
  });
  it('A allows and D denies with the focus in the card', async () => {
    await show([a], two);
    await settle(SETTLE_MS + 20);
    frame().focus();
    await press(frame(), 'a');
    expect(onAnswer).toHaveBeenLastCalledWith('a', expect.objectContaining({ id: 'a1', decision: 'allow' }));
    await settle(SETTLE_MS + 20);
    await press(frame(), 'D');
    expect(onAnswer).toHaveBeenLastCalledWith('a', expect.objectContaining({ id: 'a1', decision: 'deny' }));
  });
  it('A does nothing from elsewhere, in a field, with a modifier, or held down', async () => {
    await show([a], { a: [code('a1')] });
    await settle(SETTLE_MS + 20);
    await press(outside, 'a');
    await press(document.body, 'a');
    await press(shown().querySelector('.confirm-comment')!, 'a');
    await press(frame(), 'a', { ctrlKey: true });
    await press(frame(), 'a', { repeat: true });
    expect(onAnswer).not.toHaveBeenCalled();
  });
  it('A does nothing on a card that has only just come: a second press never allows the next one unread', async () => {
    await show([a, b], two);
    await settle(SETTLE_MS + 20);
    await show([b], two);
    await press(frame(), 'a');
    expect(onAnswer).not.toHaveBeenCalled();
    await settle(SETTLE_MS + 20);
    await press(frame(), 'a');
    expect(onAnswer).toHaveBeenCalledWith('b', expect.objectContaining({ id: 'b1' }));
  });
  it('A pressed twice in a row answers once, its chat still to take the card away', async () => {
    await show([a], two);
    await settle(SETTLE_MS + 20);
    await press(frame(), 'a');
    await press(frame(), 'a');
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });
  it('A does nothing, and is not offered, on a question or with two cards at once', async () => {
    for (const cards of [[question], [click('a1'), click('a2')]]) {
      await show([a], { a: cards });
      await settle(SETTLE_MS + 20);
      expect(host.querySelector('.needs-keys')).toBeNull();
      await press(frame(), 'a');
    }
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

describe('the focus', () => {
  it('goes to the card that comes next when it was in the one that went', async () => {
    await show([a, b], two);
    shown().querySelector<HTMLElement>('[data-decide="allow"]')!.focus();
    await show([a, b], { a: [], b: two.b }); // its chat took the card away, and tells it works later
    expect(document.activeElement).toBe(frame());
    await show([b], two);
    expect(document.activeElement).toBe(frame());
  });
  it('is not taken from elsewhere when the card changes', async () => {
    await show([a, b], two);
    frame().focus();
    outside.focus();
    await show([b], two);
    expect(document.activeElement).toBe(outside);
  });
  it('is not taken by one that arrives after the queue was empty', async () => {
    await show([a], two);
    frame().focus();
    await show([]);
    await show([b], two);
    expect(document.activeElement).toBe(document.body);
  });
});
