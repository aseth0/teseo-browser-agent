import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeEvent, fakeStorage } from './fakes/browser';

// What the model notifies the user of (user.notify, background/user-notices): where it shows, the brake of one a
// minute by conversation, nothing while its chat is in front of the user, and opening its conversation.
const storage = fakeStorage();
const notifications = { create: vi.fn(async (..._a: unknown[]) => ''), update: vi.fn(async (..._a: unknown[]) => true), clear: vi.fn(async (_id: string) => true), onClicked: fakeEvent<(id: string) => void>() };
// Who has which conversation, as the extension's pages answer.
let onScreenIn: { conversationId: string; windowId: number } | undefined;
let chatAt: Record<string, object> = {};
let inManager: string[] = [];
const sendMessage = vi.fn(async (m: { type: string; conversationId: string; inWindow?: number }) => {
  if (m.type === CHAT_SHOWING && m.inWindow !== undefined) return onScreenIn?.conversationId === m.conversationId && onScreenIn.windowId === m.inWindow ? {} : undefined;
  if (m.type === CHAT_SHOWING) return chatAt[m.conversationId];
  if (m.type === SHOW_IN_MANAGER) return inManager.includes(m.conversationId) ? { shown: true } : undefined;
  return undefined;
});
const onMessage = fakeEvent<(m: unknown, sender: { url?: string }, respond: (r: unknown) => void) => unknown>();
let focused: { id: number; focused: boolean } = { id: 1, focused: true };
const windows = { getLastFocused: async () => focused, update: vi.fn(async () => ({})), onFocusChanged: fakeEvent<(id: number) => void>(), WINDOW_ID_NONE: -1 };
const tabs = { get: vi.fn(async (id: number) => ({ id, windowId: 7 })), query: vi.fn(async () => [{ id: 9, windowId: 1 }]), update: vi.fn(async () => ({})) };
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage, { notifications, windows, tabs, runtime: { getURL: (p: string) => p, sendMessage, onMessage } }) }));
const showWhere = vi.fn(async (_w: object) => undefined);
vi.mock('../src/background/alerts', () => ({ showWhere }));
const setBadgePart = vi.fn((_part: string, _count: number) => undefined);
vi.mock('../src/background/badge', () => ({ setBadgePart }));
const showChat = vi.fn(async () => undefined);
vi.mock('../src/background/open-chat', () => ({ showChat, chatRoute: async () => ({}) }));
const openManager = vi.fn(async () => undefined);
vi.mock('../src/browser/open-manager', () => ({ openManager }));

const { CHAT_SHOWING, NOTICE_DISMISS, NOTICE_OPEN, NOTICE_SEEN, SHOW_IN_MANAGER } = await import('../src/core/protocol');
const { listenUserNotices, notifyUser } = await import('../src/background/user-notices');
const { listedNotices, noticeOf, noticesOf, USER_NOTICES, withNotice } = await import('../src/tools/user/notices');
const { userTools } = await import('../src/tools/user/user-tools');
const { stripMarks } = await import('../src/core/model-texts');
const { loadReadMarks } = await import('../src/history/read-marks');
const { unreadOf } = await import('../src/history/unread');
const { MANAGER_SHOW } = await import('../src/manager/protocol');
const { CHAT_HANDOFF } = await import('../src/widget/protocol');

listenUserNotices();
const history = [{ role: 'user' as const, parts: [{ type: 'text' as const, text: 'Watch the channel' }] }];
const tool = userTools().find((t) => t.name === 'user.notify')!;
// The tool called in a run of that conversation: its reply.
const call = async (args: unknown, conversationId = 'c1') => {
  const r = await tool.run(args, { notifyUser: (n: { title: string; message?: string }) => notifyUser({ ...n, conversationId, tabId: 4, history }) } as never);
  return stripMarks((r as { text: string }).text);
};
const listed = () => listedNotices(noticesOf(storage.session.data[USER_NOTICES]));
const unread = async (id = 'c1') => unreadOf((await loadReadMarks())[id]);
const popup = { url: '/popup.html' };
const ask = async (m: unknown, sender: { url?: string } = popup) => {
  let reply: unknown;
  onMessage.emit(m, sender, (r) => void (reply = r));
  await vi.advanceTimersByTimeAsync(3000);
  return reply;
};
const SENT = 'The user was notified.';

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  storage.reset();
  storage.local.data.convIndex = [{ id: 'c1', title: 'Orders channel', updatedAt: 1, createdAt: 1, turns: 1 }, { id: 'c2', title: 'Agents one', updatedAt: 1, createdAt: 1, turns: 1, origin: 'manager' }];
  storage.local.data['conv:c1'] = { id: 'c1', title: 'Orders channel', history };
  storage.local.data['conv:c2'] = { id: 'c2', title: 'Agents one', history, origin: 'manager' };
  onScreenIn = undefined;
  chatAt = {};
  inManager = [];
  focused = { id: 1, focused: true };
  vi.clearAllMocks();
});

describe('user.notify', () => {
  it('shows a system notification and a line in the popup, and leaves the conversation unread', async () => {
    expect(await call({ title: 'Order 1017 is late', message: 'It ships on Friday.' })).toBe(SENT);
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create.mock.calls[0]![1]).toMatchObject({ title: 'Order 1017 is late', message: 'It ships on Friday.', contextMessage: 'Orders channel' });
    expect(listed()).toEqual([expect.objectContaining({ title: 'Order 1017 is late', message: 'It ships on Friday.', conversation: 'Orders channel', more: 0, tabId: 4 })]);
    expect(await unread()).toEqual({ text: 'Order 1017 is late: It ships on Friday.', failed: false });
    expect(setBadgePart).toHaveBeenLastCalledWith('notices', 1); // counted on the toolbar icon
    await ask({ type: NOTICE_DISMISS, id: listed()[0]!.id });
    await vi.advanceTimersByTimeAsync(10);
    expect(setBadgePart).toHaveBeenLastCalledWith('notices', 0);
  });

  it('without the system notification, the popup and the unread mark still happen, and the reply is the same', async () => {
    notifications.create.mockRejectedValueOnce(new Error('No permission'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await call({ title: 'Late' })).toBe(SENT);
    quiet.mockRestore();
    expect(listed()).toHaveLength(1);
    expect(await unread()).toBeDefined();
  });

  it('needs a title, and a chat', async () => {
    await expect(call({ message: 'x' })).rejects.toThrow('title:');
    await expect(tool.run({ title: 'x' }, {} as never)).rejects.toThrow('There is no chat');
    expect(noticeOf({ title: ' a\n b ', message: '  ' })).toEqual({ title: 'a b' });
  });
});

describe('the brake', () => {
  it('one a minute by conversation goes as it is; those that follow are a count on it', async () => {
    await call({ title: 'First' });
    vi.advanceTimersByTime(12_000);
    expect(await call({ title: 'Second' })).toBe('Grouped with the notification sent 12 seconds ago: the user sees a count, not this text.');
    vi.advanceTimersByTime(8_000);
    expect(await call({ title: 'Third' })).toBe('Grouped with the notification sent 20 seconds ago: the user sees a count, not this text.');
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.update.mock.calls.at(-1)).toEqual([notifications.create.mock.calls[0]![0], expect.objectContaining({ title: 'First', message: '2 more' })]);
    expect(listed().map((n) => [n.title, n.more])).toEqual([['First', 2]]);
    expect((await unread())?.text).toBe('First · 2 more');
    // Another conversation has its own; and a minute after the first, the next one goes as it is.
    expect(await call({ title: 'Other' }, 'c2')).toBe(SENT);
    vi.advanceTimersByTime(40_000);
    expect(await call({ title: 'Fourth' })).toBe(SENT);
    expect(listed().map((n) => n.title)).toEqual(['Fourth', 'Other', 'First']);
  });

  it('holds once the first was dismissed: listed again, its count anew', async () => {
    await call({ title: 'First' });
    await call({ title: 'Second' });
    await ask({ type: NOTICE_DISMISS, id: listed()[0]!.id });
    expect(listed()).toEqual([]);
    expect(notifications.clear).toHaveBeenCalledTimes(1);
    expect(await call({ title: 'Third' })).toMatch(/^Grouped/);
    expect(listed().map((n) => [n.title, n.more])).toEqual([['First', 1]]);
  });

  it('keeps the last few of a conversation, and of all', () => {
    let all: ReturnType<typeof noticesOf> = [];
    for (let i = 0; i < 40; i++) all = withNotice(all, { id: `n${i}`, conversationId: `c${i % 8}`, conversation: '', title: `${i}`, at: i * 60_000 }).all;
    expect(all).toHaveLength(20);
    for (let i = 40; i < 50; i++) all = withNotice(all, { id: `n${i}`, conversationId: 'c0', conversation: '', title: `${i}`, at: i * 60_000 }).all;
    expect(all.filter((n) => n.conversationId === 'c0').map((n) => n.title)).toEqual(['45', '46', '47', '48', '49']);
  });
});

describe('with its chat in front of the user', () => {
  const IN_VIEW = 'Not shown apart: the user has this chat in front of them.';
  it('nothing is shown apart, nor counts for the brake', async () => {
    onScreenIn = { conversationId: 'c1', windowId: 1 };
    expect(await call({ title: 'First' })).toBe(IN_VIEW);
    expect(notifications.create).not.toHaveBeenCalled();
    expect(listed()).toEqual([]);
    expect(await unread()).toBeUndefined();
    onScreenIn = undefined;
    expect(await call({ title: 'Second' })).toBe(SENT);
  });

  it('not when it shows in another window, or another app has the focus', async () => {
    onScreenIn = { conversationId: 'c1', windowId: 2 };
    expect(await call({ title: 'First' })).toBe(SENT);
    onScreenIn = { conversationId: 'c2', windowId: 1 };
    focused = { id: 1, focused: false };
    expect(await call({ title: 'First' }, 'c2')).toBe(SENT);
  });

  it('its system notification goes once its chat comes in front, its line in the popup stays', async () => {
    await call({ title: 'First' });
    await ask({ type: NOTICE_SEEN, conversationId: 'c1' }); // on screen, yet in a window with no focus
    expect(listed()).toHaveLength(1);
    onScreenIn = { conversationId: 'c1', windowId: 1 };
    windows.onFocusChanged.emit(1);
    await vi.advanceTimersByTimeAsync(10);
    expect(listed()).toHaveLength(1);
    expect(notifications.clear).toHaveBeenCalledWith(notifications.create.mock.calls[0]![0]);
  });
});

describe('opening it', () => {
  const openIt = () => ask({ type: NOTICE_OPEN, id: listed()[0]!.id });
  it("from the extension's pages only", async () => {
    await call({ title: 'First' });
    expect(await ask({ type: NOTICE_OPEN, id: listed()[0]!.id }, { url: 'https://example.com/' })).toEqual({ shown: false });
    expect(listed()).toHaveLength(1);
  });
  it('shows its row in the Agents Panel, or the chat that has it open', async () => {
    await call({ title: 'First' });
    inManager = ['c1'];
    expect(await openIt()).toEqual({ shown: true });
    expect(showWhere).not.toHaveBeenCalled();
    expect(listed()).toEqual([]);
    inManager = [];
    chatAt = { c2: { windowId: 3, sidePanel: true } };
    await call({ title: 'Second' }, 'c2');
    await openIt();
    expect(showWhere).toHaveBeenCalledWith({ windowId: 3, sidePanel: true });
  });
  it("open nowhere: one of the Agents Panel in that panel, a tab's in its tab's side panel", async () => {
    await call({ title: 'First' }, 'c2');
    notifications.onClicked.emit(notifications.create.mock.calls[0]![0] as string);
    await vi.advanceTimersByTimeAsync(3000);
    expect(openManager).toHaveBeenCalledTimes(1);
    expect(storage.session.data[MANAGER_SHOW]).toMatchObject({ conversationId: 'c2' });
    await call({ title: 'Second' });
    await openIt();
    expect(tabs.update).toHaveBeenCalledWith(4, { active: true });
    expect(showChat).toHaveBeenCalledWith({ id: 4, windowId: 7 }, 'notice');
    expect(storage.session.data[CHAT_HANDOFF]).toMatchObject({ payload: { kind: 'conversation', conversationId: 'c1' } });
    expect(openManager).toHaveBeenCalledTimes(1);
  });
  it('where the browser lets no side panel open, in the Agents Panel', async () => {
    showChat.mockRejectedValueOnce(new Error('may only be called in response to a user gesture'));
    await call({ title: 'First' });
    await openIt();
    expect(storage.session.data[CHAT_HANDOFF]).toBeUndefined();
    expect(storage.session.data[MANAGER_SHOW]).toMatchObject({ conversationId: 'c1' });
    expect(openManager).toHaveBeenCalledTimes(1);
  });
});
