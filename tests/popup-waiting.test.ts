// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEvent } from './fakes/browser';
import type { WaitingItem } from '../src/core/protocol';

// The toolbar popup's first block, while something waits for the user (background/alerts): a line each,
// Allow and Deny on an action, Open on every one, and the list following what waits while it is open.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let items: WaitingItem[] = [];
let answered = true;
const sendMessage = vi.fn(async (m: { type: string }): Promise<unknown> => {
  if (m.type === WAITING_LIST) return { items };
  if (m.type === WAITING_ANSWER) return { answered };
  return { shown: true };
});
const onMessage = fakeEvent<(m: unknown, sender: unknown, respond: (r: unknown) => void) => unknown>();
vi.mock('wxt/browser', () => ({ browser: { runtime: { sendMessage, onMessage } } }));
const { WAITING_ANSWER, WAITING_CHANGED, WAITING_LIST, WAITING_OPEN } = await import('../src/core/protocol');
const { WaitingLines, waitingHeading } = await import('../src/entrypoints/popup/WaitingLines');

const action: WaitingItem = { id: 'q1', kind: 'action', message: 'Click "Buy" (shop.example.com)', from: 'Shopper', answerable: true, at: 1 };
const question: WaitingItem = { id: 'q2', kind: 'ask', message: 'Which one?', answerable: false, at: 2 };

let root: Root;
let box: HTMLElement;
const onDone = vi.fn((p: Promise<unknown>) => void p);
async function open(off = false) {
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  await act(async () => root.render(createElement(WaitingLines, { off, onDone })));
}
const item = (name: string) => [...box.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((b) => b.getAttribute('aria-label') === name) ?? null;
const lines = () => [...box.querySelectorAll('.popup-row')].map((r) => r.getAttribute('aria-label'));
// The background says what waits changed, as it broadcasts it.
const changed = (now: WaitingItem[]) => act(async () => {
  items = now;
  onMessage.emit({ type: WAITING_CHANGED }, {}, () => undefined);
});

beforeEach(() => {
  items = [action, question];
  answered = true;
  sendMessage.mockClear();
  onDone.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

describe('what waits, in the popup', () => {
  it('nothing while nothing waits, nor in the preview', async () => {
    items = [];
    await open();
    expect(box.innerHTML).toBe('');
    act(() => root.unmount());
    items = [action];
    sendMessage.mockClear();
    await open(true);
    expect(box.innerHTML).toBe('');
    expect(sendMessage).not.toHaveBeenCalled();
  });
  it('a line each under how many: what it is, its message, who asks', async () => {
    await open();
    expect(box.querySelector('#popup-waiting')?.textContent).toBe('2 wait for you');
    expect(waitingHeading(1)).toBe('1 waits for you');
    expect(lines()).toEqual(['Action to confirm: Click "Buy" (shop.example.com)', 'Question: Which one?']);
    expect(box.querySelector('.popup-row .popup-row-sub')?.textContent).toBe('Shopper: Click "Buy" (shop.example.com)');
  });
  it('Allow and Deny on an action only; Open on every line', async () => {
    await open();
    expect(item('Allow: Click "Buy" (shop.example.com)')).not.toBeNull();
    expect(item('Deny: Click "Buy" (shop.example.com)')).not.toBeNull();
    expect(item('Allow: Which one?')).toBeNull();
    expect(item('Deny: Which one?')).toBeNull();
    expect(item('Open: Which one?')).not.toBeNull();
  });
  it('Allow answers it this once; it leaves the list once the background says it changed', async () => {
    await open();
    await act(async () => item('Allow: Click "Buy" (shop.example.com)')!.click());
    expect(sendMessage).toHaveBeenCalledWith({ type: WAITING_ANSWER, id: 'q1', allow: true });
    await changed([question]);
    expect(lines()).toEqual(['Question: Which one?']);
    expect(box.querySelector('#popup-waiting')?.textContent).toBe('1 waits for you');
  });
  it('Deny answers no; already answered elsewhere, the list is asked again', async () => {
    await open();
    answered = false;
    items = [question];
    await act(async () => item('Deny: Click "Buy" (shop.example.com)')!.click());
    expect(sendMessage).toHaveBeenCalledWith({ type: WAITING_ANSWER, id: 'q1', allow: false });
    expect(lines()).toEqual(['Question: Which one?']);
  });
  it('Open shows the chat that waits and closes the popup', async () => {
    await open();
    await act(async () => item('Open: Which one?')!.click());
    expect(sendMessage).toHaveBeenCalledWith({ type: WAITING_OPEN, id: 'q2' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  it('one asked while it is open joins the list; all answered, the block goes', async () => {
    items = [];
    await open();
    await changed([question]);
    expect(lines()).toEqual(['Question: Which one?']);
    await changed([]);
    expect(box.innerHTML).toBe('');
  });
});
