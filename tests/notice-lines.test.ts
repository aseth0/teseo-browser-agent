// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeEvent, fakeStorage } from './fakes/browser';

// What the model notified, as the popup lists it, and as the chat keeps it under its call.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const storage = fakeStorage();
const sendMessage = vi.fn(async () => ({ shown: true }));
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage, { runtime: { sendMessage, onMessage: fakeEvent() } }) }));
const { NoticeLines } = await import('../src/entrypoints/popup/NoticeLines');
const { NOTICE_DISMISS, NOTICE_OPEN } = await import('../src/core/protocol');
const { USER_NOTICES } = await import('../src/tools/user/notices');
const { ToolCall } = await import('../src/ui/chat/ToolCallView');

let root: Root;
const box = document.body.appendChild(document.createElement('div'));
const render = async (el: ReturnType<typeof createElement>) => {
  root = createRoot(box);
  await act(async () => root.render(el));
};
afterEach(() => {
  act(() => root.unmount());
  storage.reset();
});

describe("the popup's notifications", () => {
  const notice = { id: 'n1', conversationId: 'c1', conversation: 'Orders channel', title: 'Order 1017 is late', message: 'It ships on Friday.', at: 1, more: 2 };
  it('a line each with its count and conversation, opened or dismissed; those seen are not listed', async () => {
    storage.session.data[USER_NOTICES] = [notice, { ...notice, id: 'n2', title: 'Seen', seen: true }, { broken: 1 }];
    const onDone = vi.fn();
    await render(createElement(NoticeLines, { off: false, onDone }));
    expect(box.querySelector('#popup-notices')?.textContent).toBe('1 notification');
    expect(box.querySelector('.popup-row-main')?.textContent).toBe('Order 1017 is lateIt ships on Friday.2 more · Orders channel');
    const button = (name: string) => box.querySelector<HTMLButtonElement>(`[aria-label="${name}: Order 1017 is late"]`)!;
    await act(async () => button('Dismiss').click());
    expect(sendMessage).toHaveBeenLastCalledWith({ type: NOTICE_DISMISS, id: 'n1' });
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => button('Open').click());
    expect(sendMessage).toHaveBeenLastCalledWith({ type: NOTICE_OPEN, id: 'n1' });
    expect(onDone).toHaveBeenCalledTimes(1);
    await act(async () => storage.session.set({ [USER_NOTICES]: [{ ...notice, seen: true }] }));
    expect(box.innerHTML).toBe('');
  });
});

describe('in the chat', () => {
  const call = (isError = false) => createElement(ToolCall, { id: 't1', name: 'user__notify', args: { title: 'Export ready', message: 'It has 12 rows.' }, running: false, result: { type: 'tool_result', toolCallId: 't1', content: 'x', ...(isError && { isError }) } as never });
  it('a row with its title and message; none for a call refused', async () => {
    await render(call());
    expect(box.querySelector('.notice-row')?.textContent?.trim()).toBe('Export readyIt has 12 rows.');
    act(() => root.unmount());
    await render(call(true));
    expect(box.querySelector('.notice-row')).toBeNull();
  });
});
