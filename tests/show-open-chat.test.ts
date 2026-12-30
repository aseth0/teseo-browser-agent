import { beforeEach, expect, it, vi } from 'vitest';
import { fakeEvent } from './fakes/browser';

// Going to the chat that has a conversation open (background/show-open-chat), asked by an extension page only.
let inManager = false;
let place: object | undefined;
const sendMessage = vi.fn(async (m: { type: string }) => (m.type === SHOW_IN_MANAGER ? (inManager ? { shown: true } : undefined) : place));
const onMessage = fakeEvent<(m: unknown, sender: { url?: string }, respond: (r: unknown) => void) => unknown>();
vi.mock('wxt/browser', () => ({ browser: { runtime: { getURL: (p: string) => `chrome-extension://x${p}`, sendMessage, onMessage } } }));
const showWhere = vi.fn(async (_w: object) => undefined);
vi.mock('../src/background/alerts', () => ({ showWhere }));
const { SHOW_IN_MANAGER, SHOW_OPEN_CHAT } = await import('../src/core/protocol');
const { listenShowOpenChat } = await import('../src/background/show-open-chat');
listenShowOpenChat();

const ask = async (url = 'chrome-extension://x/sidepanel.html') => {
  const respond = vi.fn();
  onMessage.emit({ type: SHOW_OPEN_CHAT, conversationId: 'c1' }, { url }, respond);
  await vi.waitFor(() => expect(respond).toHaveBeenCalled());
  return respond.mock.calls[0]![0];
};
beforeEach(() => {
  inManager = false;
  place = undefined;
  vi.clearAllMocks();
});

it('shows its row in the Agents Panel, which brings itself to the front', async () => {
  inManager = true;
  expect(await ask()).toEqual({ shown: true });
  expect(showWhere).not.toHaveBeenCalled();
});
it('shows the chat that says it has it, where it is', async () => {
  place = { tabId: 4, sidePanel: true };
  expect(await ask()).toEqual({ shown: true });
  expect(showWhere).toHaveBeenCalledWith(place);
});
it('says when no chat answers, and does nothing for a web page', async () => {
  expect(await ask()).toEqual({ shown: false });
  sendMessage.mockClear();
  expect(await ask('https://shop.example.com/')).toEqual({ shown: false });
  expect(sendMessage).not.toHaveBeenCalled();
});
