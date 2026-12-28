// @vitest-environment jsdom
// The chat's chapters as you use them: the pin under a message, the title typed above it, the divider,
// and the contents that bring one into view.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../src/ui/useCollection', () => ({ useCollection: () => [] }));
const { ChatHistory } = await import('../src/ui/ChatMessages');
const { ChatActionsContext, ChatViewContext } = await import('../src/ui/chat/contexts');
const { ChapterContents } = await import('../src/ui/chat/ChapterViews');
const { withChapter } = await import('../src/ui/chat/chapters');
const { agentReducer, initialAgentState } = await import('../src/entrypoints/sidepanel/agent-state');

const user = (text: string): Message => ({ role: 'user', parts: [{ type: 'text', text }] });
const answer = (text: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text }] });

// The chat with its history kept here, as the panel keeps it: `setChapter` changes it.
function mount(history: Message[], { preview = false, steps = 'grouped' as 'grouped' | 'inline' } = {}) {
  const box = document.createElement('div');
  document.body.append(box);
  const root = createRoot(box);
  const state = { history };
  const setChapter = vi.fn((m: Message, title: string | undefined) => {
    state.history = withChapter(state.history, m, title);
    show();
  });
  const show = () =>
    act(() => root.render(
      createElement(ChatViewContext.Provider, { value: { steps } },
        createElement(ChatActionsContext.Provider, { value: { busy: false, ...(!preview && { setChapter }) } },
          createElement(ChatHistory, { history: state.history, results: new Map(), running: false, format: 'plain' }))),
    ));
  show();
  return { box, state, setChapter, show };
}
const pins = (box: HTMLElement) => [...box.querySelectorAll<HTMLButtonElement>('button[aria-label="Start a chapter here"], button[aria-label^="Chapter \\""]')];
const dividers = (box: HTMLElement) => [...box.querySelectorAll('.chapter-divider')].map((d) => d.textContent);
const press = (el: HTMLElement, key: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));

describe('a chapter in the chat', () => {
  for (const steps of ['grouped', 'inline'] as const)
    it(`starts from the pin under your message or an answer, its title typed above it (${steps})`, () => {
      const { box, state, setChapter } = mount([user('Log in to the store'), answer('Logged in.'), user('Compare the prices'), answer('Plan B is cheaper.')], { steps });
      expect(pins(box)).toHaveLength(4);
      expect(dividers(box)).toEqual([]);
      act(() => pins(box)[2]!.click()); // your second message
      const input = box.querySelector<HTMLInputElement>('input[aria-label="Chapter title"]')!;
      expect(input.value).toBe('Compare the prices');
      expect(document.activeElement).toBe(input);
      input.value = 'Prices';
      press(input, 'Enter');
      expect(setChapter).toHaveBeenCalledWith(expect.objectContaining({ role: 'user' }), 'Prices');
      expect(state.history[2]!.chapter).toBe('Prices');
      expect(dividers(box)).toEqual(['Prices']);
      expect(box.querySelector('input')).toBeNull();
      // On the last answer: its divider goes above the answer, after your message.
      act(() => pins(box)[3]!.click());
      press(box.querySelector<HTMLInputElement>('input[aria-label="Chapter title"]')!, 'Enter');
      expect(state.history[3]!.chapter).toBe('Plan B is cheaper.');
      const order = [...box.querySelectorAll('.chapter-divider, .msg')].map((e) => e.textContent);
      expect(order.slice(-4)).toEqual(['Prices', 'Compare the prices', 'Plan B is cheaper.', 'Plan B is cheaper.']);
      expect(pins(box)[2]!.getAttribute('aria-pressed')).toBe('true');
    });

  it('is retitled from its divider, Escape leaving it as it was, and taken away with ×', () => {
    const history = [user('Log in to the store'), answer('Logged in.')];
    const { box, state } = mount(withChapter(history, history[0]!, 'Login'));
    act(() => box.querySelector<HTMLButtonElement>('.chapter-divider .link-button')!.click());
    const input = box.querySelector<HTMLInputElement>('input[aria-label="Chapter title"]')!;
    expect(input.value).toBe('Login');
    input.value = 'Other';
    press(input, 'Escape');
    expect(state.history[0]!.chapter).toBe('Login');
    act(() => box.querySelector<HTMLButtonElement>('button[aria-label="Remove the chapter \\"Login\\" (the messages stay)"]')!.click());
    expect(state.history[0]).not.toHaveProperty('chapter');
    expect(dividers(box)).toEqual([]);
  });

  it('keeps the title being typed when the turn replaces your message with a copy, and saves it there', () => {
    const { box, state, show } = mount([user('Log in to the store'), answer('Logged in.'), user('Compare the prices')]);
    act(() => pins(box)[2]!.click());
    const input = box.querySelector<HTMLInputElement>('input[aria-label="Chapter title"]')!;
    input.value = 'Pri';
    // The turn going on adds to your message (the tools it matched): a copy, as the panel's state makes it.
    state.history = agentReducer({ ...initialAgentState('c'), history: state.history, busy: true }, { type: 'event', event: { type: 'tool-match', match: { groups: [], offered: [] } } as never }).history;
    show();
    expect(box.querySelector('input[aria-label="Chapter title"]')).toBe(input);
    expect(input.value).toBe('Pri');
    press(input, 'Enter');
    expect(state.history[2]!.chapter).toBe('Pri');
    expect(state.history[2]!.toolMatch).toBeDefined();
  });

  it('is kept when you leave the field, and an empty title is the message\'s first words', () => {
    const { box, state } = mount([user('Log in to the store'), answer('Logged in.')]);
    act(() => pins(box)[0]!.click());
    let input = box.querySelector<HTMLInputElement>('input[aria-label="Chapter title"]')!;
    input.value = 'Login';
    act(() => input.blur());
    expect(state.history[0]!.chapter).toBe('Login');
    act(() => box.querySelector<HTMLButtonElement>('.chapter-divider .link-button')!.click());
    input = box.querySelector<HTMLInputElement>('input[aria-label="Chapter title"]')!;
    input.value = '   ';
    press(input, 'Enter');
    expect(state.history[0]!.chapter).toBe('Log in to the store');
  });

  it('does not keep the title on the Enter that ends a composition (IME)', () => {
    const { box, state } = mount([user('Log in to the store'), answer('Logged in.')]);
    act(() => pins(box)[0]!.click());
    const input = box.querySelector<HTMLInputElement>('input[aria-label="Chapter title"]')!;
    act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })));
    expect(state.history[0]).not.toHaveProperty('chapter');
    expect(box.querySelector('input[aria-label="Chapter title"]')).toBe(input);
  });

  it('exposes its title and its × to assistive technology (a group, not a separator)', () => {
    const history = [user('Log in to the store'), answer('Logged in.')];
    const { box } = mount(withChapter(history, history[0]!, 'Login'));
    const divider = box.querySelector('.chapter-divider')!;
    expect(divider.getAttribute('role')).toBe('group');
    expect(divider.getAttribute('aria-label')).toBe('Chapter: Login');
  });

  it('is none where the title is not text, and the chat shows as usual', () => {
    const odd = [{ ...user('Log in to the store'), chapter: 42 }, answer('Logged in.')] as unknown as Message[];
    const { box } = mount(odd);
    expect(dividers(box)).toEqual([]);
    expect(pins(box).map((p) => p.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
  });

  it('shows without a pin or a way to change it where the chat only shows the conversation', () => {
    const history = [user('Log in to the store'), answer('Logged in.')];
    const { box } = mount(withChapter(history, history[0]!, 'Login'), { preview: true });
    expect(pins(box)).toEqual([]);
    expect(dividers(box)).toEqual(['Login']);
    expect(box.querySelector('.chapter-divider button')).toBeNull();
  });
});

describe("the chat's contents", () => {
  it('show once there is a chapter, list them, and bring the one chosen into view', () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.textContent ?? '');
    };
    const history = [user('Log in'), answer('Done.'), user('Compare the prices'), answer('B.')];
    const box = document.createElement('div');
    document.body.append(box);
    const root = createRoot(box);
    const scroller = { current: box };
    const show = (h: Message[]) => act(() => root.render(createElement('div', null,
      createElement(ChapterContents, { history: h, scroller }),
      createElement(ChatActionsContext.Provider, { value: { busy: false, setChapter: () => {} } },
        createElement(ChatHistory, { history: h, results: new Map(), running: false, format: 'plain' })))));
    show(history);
    expect(box.querySelector('.chapter-contents')).toBeNull();
    const pinned = withChapter(withChapter(history, history[0]!, 'Login'), history[2]!, 'Prices');
    show(pinned);
    const button = box.querySelector<HTMLButtonElement>('button[aria-label="Chapters (2)"]')!;
    act(() => button.click());
    const items = [...box.querySelectorAll<HTMLButtonElement>('[role="menu"][aria-label="Chapters"] [role="menuitem"]')];
    expect(items.map((i) => i.textContent)).toEqual(['1Login', '2Prices']);
    expect(items.includes(document.activeElement as HTMLButtonElement)).toBe(true);
    press(document.activeElement as HTMLElement, 'ArrowDown');
    act(() => items[1]!.click());
    expect(scrolled).toEqual(['Prices']);
    expect(box.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
