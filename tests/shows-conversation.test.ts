// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { fakeEvent } from './fakes/browser';

// What a page that shows a conversation answers the background (background/user-notices): only for that one, on
// screen in the window asked for; where its chat is, only a chat; and that it is seen, as it comes on screen.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const onMessage = fakeEvent<(m: unknown, sender: unknown, respond: (r: unknown) => void) => unknown>();
const sendMessage = vi.fn(async () => undefined);
vi.mock('wxt/browser', () => ({ browser: { runtime: { onMessage, sendMessage }, windows: { getCurrent: async () => ({ id: 2 }) } } }));
const { useShowsConversation } = await import('../src/ui/useShowsConversation');
const { CHAT_SHOWING, NOTICE_SEEN } = await import('../src/core/protocol');

const ask = async (m: object) => {
  const respond = vi.fn();
  const answers = onMessage.emit({ type: CHAT_SHOWING, ...m }, {}, respond).some((r) => r === true) || respond.mock.calls.length > 0;
  await new Promise((r) => setTimeout(r, 0));
  return answers ? respond.mock.calls[0]?.[0] : 'silent';
};

it('answers for the conversation it shows, and tells once it is on screen', async () => {
  const root = createRoot(document.createElement('div'));
  function Page({ onScreen, chat }: { onScreen: boolean; chat: boolean }) {
    useShowsConversation('c1', onScreen, chat ? async () => ({ tabId: 5 }) : undefined);
    return null;
  }
  const show = (onScreen: boolean, chat: boolean) => act(async () => root.render(createElement(Page, { onScreen, chat })));
  await show(false, true);
  expect(await ask({ conversationId: 'c1', inWindow: 2 })).toBe('silent');
  expect(await ask({ conversationId: 'c1' })).toEqual({ tabId: 5 });
  expect(await ask({ conversationId: 'c2' })).toBe('silent');
  expect(sendMessage).not.toHaveBeenCalled();
  await show(true, true);
  expect(sendMessage).toHaveBeenCalledWith({ type: NOTICE_SEEN, conversationId: 'c1' });
  expect(await ask({ conversationId: 'c1', inWindow: 2 })).toEqual({});
  expect(await ask({ conversationId: 'c1', inWindow: 3 })).toBe('silent');
  await show(true, false); // shown to read only: its chat is another page's
  expect(await ask({ conversationId: 'c1' })).toBe('silent');
  await act(async () => root.unmount());
  expect(await ask({ conversationId: 'c1', inWindow: 2 })).toBe('silent');
});
