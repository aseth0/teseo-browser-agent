// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { StartedAgent } from '../src/manager/protocol';
import type { Confirmation } from '../src/entrypoints/sidepanel/agent-state';

// The top bar's button of the agents a chat started: its states, its panel's rows, the card a row shows while its
// info button is pointed at or focused, or kept by a click on it, and the actions they ask, folded under their rows
// and in the chat.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} unobserve() {} } as unknown as typeof ResizeObserver;
vi.mock('../src/ui/floating-frame', () => ({ FLOATING: false, MANAGER: false, FULL: false, PREVIEW: false }));
const { StartedAsks, StartedButton, cardsBesideStarted, needingYou } = await import('../src/entrypoints/sidepanel/StartedAgents');

const now = Date.now();
const working: StartedAgent = { row: 'a1', agent: 'Worker', state: 'working', title: 'Compare the prices', since: now - 71_000, stepAt: now - 4000, on: 'model', step: 2, maxSteps: 15, lastTool: 'browser__find', calls: 5, tokens: 18_400, conversation: 'c1' };
const asking: StartedAgent = { row: 'b2', agent: 'Worker', state: 'waiting', title: 'Refund the order', since: now - 40_000, conversation: 'c2' };
const done: StartedAgent = { row: 'd4', agent: 'Writer', state: 'done', title: 'Draft the summary', since: now - 180_000, calls: 9, conversation: 'c3' };

// The button, its panel opened.
async function strip(agents: StartedAgent[], confirmations: Confirmation[] = [], current?: string) {
  const { box, on } = await mount(agents, confirmations, current);
  await act(async () => box.querySelector<HTMLButtonElement>('.started-button > button')!.click());
  const point = (i: number) => act(async () => void box.querySelectorAll('.started-info')[i]!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
  const button = (name: string) => [...box.querySelectorAll<HTMLButtonElement>('.started-card button')].find((b) => b.textContent === name);
  return { box, on, point, button };
}

async function mount(agents: StartedAgent[], confirmations: Confirmation[] = [], current?: string) {
  const box = document.createElement('div');
  document.body.append(box);
  const on = { open: vi.fn(), stop: vi.fn(), respond: vi.fn() };
  await act(async () => createRoot(box).render(createElement(StartedButton, { agents, current, onOpen: on.open, onStop: on.stop, confirmations, onRespond: on.respond })));
  return { box, on };
}

describe("the button of a chat's agents started", () => {
  it('is off while the chat has started none', async () => {
    const { box } = await mount([]);
    const b = box.querySelector<HTMLButtonElement>('.started-button > button')!;
    expect(b.disabled).toBe(true);
    expect(b.title).toBe('Agents started: none in this conversation');
    expect(b.querySelector('.started-button-count')).toBeNull();
  });

  it('is lit with how many once it has, and its panel lists them by state', async () => {
    const { box } = await mount([working, done]);
    const b = box.querySelector<HTMLButtonElement>('.started-button > button')!;
    expect(b.disabled).toBe(false);
    expect(b.className).toBe('icon-button lit');
    expect(b.querySelector('.started-button-count')!.textContent).toBe('2');
    expect(b.querySelector('.started-button-mark')).toBeNull();
    expect(b.title).toBe('Agents started: 1 working, 1 done');
    expect(box.querySelector('.started-pop')).toBeNull();
    await act(async () => b.click());
    expect(b.getAttribute('aria-expanded')).toBe('true');
    expect(box.querySelectorAll('.started-pop .started-row')).toHaveLength(2);
    // Escape closes it.
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(box.querySelector('.started-pop')).toBeNull();
  });

  it('is marked with how many need you: waiting for you, or asking to allow an action', async () => {
    const ask: Confirmation = { kind: 'action', id: 'q1', summary: 'Go', host: '', row: 'a1' };
    const { box } = await mount([working, asking, done], [ask]);
    const b = box.querySelector<HTMLButtonElement>('.started-button > button')!;
    expect(b.className).toBe('icon-button needs');
    expect(b.querySelector('.started-button-mark')!.textContent).toBe('2');
    expect(b.title).toBe('Agents started: 1 waiting for you, 1 working, 1 done (2 need you)');
    expect(needingYou([working, done], [])).toBe(0);
  });

  it('closes its panel as it opens a session', async () => {
    const { box, on } = await strip([working, done]);
    await act(async () => box.querySelector<HTMLElement>('.started-row')!.click());
    expect(on.open).toHaveBeenCalledWith(working);
    expect(box.querySelector('.started-pop')).toBeNull();
  });
});

describe("a started agent's card", () => {
  it('shows none until the info button of a row is pointed at; then what it waits for, how far it is, its last tool and its task', async () => {
    const { box, point, button, on } = await strip([working, done]);
    expect(box.querySelector('.started-card')).toBeNull();
    // The row itself shows none: only its info button.
    await act(async () => void box.querySelector('.started-row')!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    expect(box.querySelector('.started-card')).toBeNull();
    await point(0);
    const card = box.querySelector('.started-card')!;
    expect(card.querySelector('.started-card-lead')!.textContent).toMatch(/^Waiting for the model · \d+s$/);
    const lines = [...card.querySelectorAll('.started-card-line')].map((l) => l.textContent);
    expect(lines[0]).toMatch(/^Step 2\/15 · 1m · 5 tool calls · ↑ 18k tokens$/);
    expect(lines[1]).toBe('Last: browser.find');
    expect(card.querySelector('.started-card-task')!.textContent).toBe('Task: Compare the prices');
    expect(button('Open ↗')).toBeUndefined();
    // Stop asks first, in its row.
    await act(async () => button('Stop')!.click());
    expect(on.stop).not.toHaveBeenCalled();
    expect(box.querySelector('.started-confirm')).not.toBeNull();
  });

  it('a click on the info button keeps the card shown, the next one hides it, and neither opens the session', async () => {
    const { box, on } = await strip([working, done]);
    const info = box.querySelectorAll<HTMLButtonElement>('.started-info')[0]!;
    await act(async () => info.click());
    expect(box.querySelector('.started-card')).not.toBeNull();
    expect(info.getAttribute('aria-pressed')).toBe('true');
    await act(async () => info.click());
    expect(box.querySelector('.started-card')).toBeNull();
    expect(on.open).not.toHaveBeenCalled();
  });

  it('one that ended says so and is removed from it', async () => {
    const { box, point, button, on } = await strip([working, done]);
    await point(1);
    expect(box.querySelector('.started-card-lead')!.textContent).toMatch(/^Done · 3m \d*s? ?ago$|^Done · 3m ago$/);
    await act(async () => button('Remove')!.click());
    expect(on.stop).toHaveBeenCalledWith('d4');
  });

  it('one that asks to allow an action has it under its row, folded to a line, answered there when there is nothing to read', async () => {
    const ask: Confirmation = { kind: 'action', id: 'q1', tool: 'browser__click', summary: 'Click "Refund"', details: [{ label: 'Element', value: 'button#refund' }], host: 'shop.example.com', agent: 'Worker', row: 'b2' };
    const { box, on } = await strip([asking, working], [ask]);
    const row = box.querySelector('.started-row')!;
    expect(row.classList.contains('asking')).toBe(true);
    expect(row.querySelector('.started-now')!.textContent).toBe('Asks you');
    // No card of its own under the rows: the line, folded, says who, what and where.
    expect(box.querySelector('.started-card')).toBeNull();
    const fold = row.querySelector<HTMLButtonElement>('.started-ask-fold')!;
    expect(fold.textContent).toBe('▸browser.clickClick "Refund"· shop.example.com');
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(row.querySelector('.confirm')).toBeNull();
    const answer = (name: string) => [...row.querySelectorAll<HTMLButtonElement>('.started-answer')].find((b) => b.textContent === name);
    expect(answer('Review')).toBeUndefined();
    await act(async () => answer('Allow')!.click());
    expect(on.respond).toHaveBeenCalledWith('q1', 'allow');
    await act(async () => answer('Deny')!.click());
    expect(on.respond).toHaveBeenLastCalledWith('q1', 'deny');
    // Unfolded by a click: the chat's card for it, whole, without its first line (the line is it).
    await act(async () => fold.click());
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    expect(answer('Allow')).toBeUndefined();
    const card = row.querySelector('.confirm.bare')!;
    expect(card.querySelector('.confirm-head')).toBeNull();
    expect([...card.querySelectorAll('.confirm-details > div')].map((d) => d.textContent)).toEqual(['Elementbutton#refund']);
    expect(card.querySelector('.confirm-comment')).not.toBeNull();
    const comment = card.querySelector<HTMLInputElement>('.confirm-comment')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(comment, 'only this one');
      comment.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...card.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Allow')!.click());
    expect(on.respond).toHaveBeenLastCalledWith('q1', 'allow', 'only this one', undefined);
    // None of it opens its session.
    expect(on.open).not.toHaveBeenCalled();
    // Pointed at, its info card says where it is answered, with no answer of its own.
    await act(async () => void row.querySelector('.started-info')!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    const info = box.querySelector('.started-card')!;
    expect(info.textContent).toContain('It asks you to allow browser.click: answer under its row.');
    expect([...info.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Stop']);
  });

  it('one with something to read first only unfolds; one asking twice has a line for each', async () => {
    const long: Confirmation = { kind: 'action', id: 'q1', tool: 'browser__type', summary: 'Type the reply', details: [{ label: 'Text', value: 'Hello,\nthanks for writing in.' }], host: 'mail.example.com', row: 'b2' };
    const plain: Confirmation = { kind: 'action', id: 'q2', tool: 'browser__click', summary: 'Click "Send"', host: 'mail.example.com', row: 'b2' };
    const { box, on } = await strip([asking], [long, plain]);
    const row = box.querySelector('.started-row')!;
    expect(row.querySelector('.started-now')!.textContent).toBe('Asks you · 2 actions');
    const lines = [...row.querySelectorAll('.started-ask')];
    expect(lines.map((l) => [...l.querySelectorAll('.started-answer')].map((b) => b.textContent))).toEqual([['Review'], ['Allow', 'Deny']]);
    await act(async () => lines[0]!.querySelector<HTMLButtonElement>('.started-answer')!.click());
    expect(on.respond).not.toHaveBeenCalled();
    expect(lines[0]!.querySelector('.confirm.bare .confirm-box')!.textContent).toBe('Hello,\nthanks for writing in.');
    // Several unfold at once.
    await act(async () => lines[1]!.querySelector<HTMLButtonElement>('.started-ask-fold')!.click());
    expect(row.querySelectorAll('.confirm.bare')).toHaveLength(2);
    // Folded again by its line.
    await act(async () => lines[0]!.querySelector<HTMLButtonElement>('.started-ask-fold')!.click());
    expect(row.querySelectorAll('.confirm.bare')).toHaveLength(1);
  });

  it('in the chat, each action a listed agent asks is a line led by who asks, apart from the chat\'s own cards', async () => {
    const ask: Confirmation = { kind: 'action', id: 'q1', tool: 'browser__click', summary: 'Click "Refund"', host: 'shop.example.com', row: 'b2' };
    const own: Confirmation = { kind: 'action', id: 'q2', summary: 'Go', host: '' };
    const chat = document.createElement('div');
    document.body.append(chat);
    const respond = vi.fn();
    const chatRoot = createRoot(chat);
    await act(async () => chatRoot.render(createElement(StartedAsks, { agents: [asking, working], confirmations: [ask, own], onRespond: respond })));
    const lines = [...chat.querySelectorAll('.started-asks-chat .started-ask')];
    expect(lines.map((l) => l.querySelector('.started-ask-fold')!.textContent)).toEqual(['▸↳ Workerbrowser.clickClick "Refund"· shop.example.com']);
    expect(lines[0]!.getAttribute('aria-label')).toBe('Worker asks you');
    await act(async () => lines[0]!.querySelector<HTMLButtonElement>('.started-answer.allow')!.click());
    expect(respond).toHaveBeenCalledWith('q1', 'allow');
    // None asking: nothing.
    await act(async () => chatRoot.render(createElement(StartedAsks, { agents: [asking], confirmations: [own], onRespond: respond })));
    expect(chat.innerHTML).toBe('');
    await act(async () => chatRoot.unmount());
    chat.remove();
    // Not one of the chat's own cards, while its agent is listed.
    expect(cardsBesideStarted([ask, own], [asking]).map((c) => c.id)).toEqual(['q2']);
    expect(cardsBesideStarted([ask], []).map((c) => c.id)).toEqual(['q1']);
  });

  it('a click on a row opens its session; not on its stop, and not on the one shown, which is marked', async () => {
    const { box, on } = await strip([working, done], [], 'd4');
    const rows = [...box.querySelectorAll<HTMLElement>('.started-row')];
    expect(rows.map((r) => r.classList.contains('here'))).toEqual([false, true]);
    expect(rows[1]!.getAttribute('aria-current')).toBe('true');
    await act(async () => rows[0]!.querySelector<HTMLButtonElement>('.started-actions button')!.click());
    await act(async () => rows[1]!.click());
    expect(on.open).not.toHaveBeenCalled();
    // The row, and its own button (the keyboard's way).
    await act(async () => rows[0]!.click());
    expect(on.open.mock.calls).toEqual([[working]]);
    const again = await strip([working, done], [], 'd4');
    await act(async () => again.box.querySelector<HTMLButtonElement>('.started-row .started-open')!.click());
    expect(again.on.open.mock.calls).toEqual([[working]]);
  });
});
