import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEvent } from './fakes/browser';

// Alerts for what waits for the user (core/interaction-kinds, background/alerts): each kind's level,
// nothing while the chat is in view, the badge and the notification, cleared once answered.
const notifications = { create: vi.fn(async () => ''), clear: vi.fn(async () => true), onClicked: fakeEvent<(id: string) => void>() };
const sendMessage = vi.fn(async (_m: unknown) => undefined);
const onMessage = fakeEvent<(m: unknown, sender: { url?: string; tab?: { id: number } }, respond: (r: unknown) => void) => unknown>();
const tabs = { get: vi.fn(async (id: number) => ({ id, windowId: 7 })), query: vi.fn(async () => []), update: vi.fn(async () => ({})) };
const windows = { update: vi.fn(async () => ({})) };
vi.mock('wxt/browser', () => ({ browser: { notifications, runtime: { getURL: (p: string) => p, sendMessage, onMessage }, tabs, windows } }));
const showChat = vi.fn(async () => undefined);
vi.mock('../src/background/open-chat', () => ({ showChat }));
let stored: Record<string, unknown> = {};
vi.mock('../src/background/settings', () => ({ settingsNow: async () => stored }));
const setBadgePart = vi.fn();
vi.mock('../src/background/badge', () => ({ setBadgePart }));
vi.mock('../src/background/panel-mode', () => ({ panelFollowsNow: () => true }));
vi.mock('../src/background/panel-windows', () => ({ panelShownIn: () => false }));

const { INTERACTION_KINDS, alertOf, levelOf } = await import('../src/core/interaction-kinds');
const { alertLevel } = await import('../src/storage/settings-select');
const { alertRaised, answerWaiting, clearAlert, listenAlerts, raiseAlert, waitingNow } = await import('../src/background/alerts');
const { WAITING_ANSWER, WAITING_CHANGED, WAITING_LIST, WAITING_OPEN } = await import('../src/core/protocol');
const { questionAlert } = await import('../src/background/question-kinds');
const { sessionAlerts } = await import('../src/background/session-alerts');
const { createQuestions } = await import('../src/core/questions');

const where = { windowId: 1, sidePanel: true };
const badgeNow = () => setBadgePart.mock.calls.at(-1)?.[1] as boolean | undefined;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  stored = {};
  notifications.create.mockClear();
  notifications.clear.mockClear();
  setBadgePart.mockClear();
  sendMessage.mockClear();
});

describe('the alert levels', () => {
  it('by urgency, by default: what stops a run notifies, what waits to be looked at marks the badge', () => {
    const levels = Object.fromEntries(INTERACTION_KINDS.map((k) => [k, levelOf(undefined, k)]));
    expect(levels).toEqual({
      action: 'notify', access: 'notify', ask: 'notify', 'sign-in': 'notify', pick: 'notify', 'agent-waiting': 'notify',
      'out-of-steps': 'badge', 'step-limit': 'badge', recording: 'badge',
    });
  });
  it("the user's level, else the default; an unknown value reads as the default", () => {
    expect(alertLevel({ interactions: { action: 'silent' } }, 'action')).toBe('silent');
    expect(alertLevel({ interactions: { recording: 'notify' } }, 'recording')).toBe('notify');
    expect(alertLevel({ interactions: { ask: 'loud' as never } }, 'ask')).toBe('notify');
    expect(alertLevel({}, 'step-limit')).toBe('badge');
  });
  it('nothing while the chat is in view; notify is the badge and a notification', () => {
    expect(alertOf('notify', true)).toEqual({ badge: false, notify: false });
    expect(alertOf('notify', false)).toEqual({ badge: true, notify: true });
    expect(alertOf('badge', false)).toEqual({ badge: true, notify: false });
    expect(alertOf('silent', false)).toEqual({ badge: false, notify: false });
  });
});

describe('what a question is', () => {
  it('by its card; in the Agents Panel, that panel agent waiting', () => {
    expect(questionAlert({ type: 'confirm', id: 'q', summary: 'Click "Buy"', host: 'shop.example.com' })).toEqual({ kind: 'action', message: 'Click "Buy" (shop.example.com)' });
    expect(questionAlert({ type: 'more-steps', id: 'q', agent: 'Researcher', steps: 15 })?.kind).toBe('out-of-steps');
    expect(questionAlert({ type: 'user-request', id: 'q', request: { kind: 'ask', questions: [{ question: 'Which one?', type: 'text' }] } })).toEqual({ kind: 'ask', message: 'Which one?' });
    expect(questionAlert({ type: 'user-request', id: 'q', request: { kind: 'pick', prompt: 'The price' } })?.kind).toBe('pick');
    expect(questionAlert({ type: 'user-request', id: 'q', request: { kind: 'sign-in', url: 'https://example.com', tabId: 3 } })?.kind).toBe('sign-in');
    expect(questionAlert({ type: 'confirm', id: 'q', summary: 'x', host: '' }, true)?.kind).toBe('agent-waiting');
    expect(questionAlert({ type: 'user-closed', id: 'q' })).toBeUndefined();
  });
});

describe('an alert', () => {
  it('none while the chat is in view', async () => {
    await raiseAlert('a1', 'action', { message: 'm', where, inView: true });
    expect(notifications.create).not.toHaveBeenCalled();
    expect(setBadgePart).not.toHaveBeenCalled();
    expect(alertRaised('a1')).toBe(false);
  });
  it('notify: the "!" and a silent notification, both cleared once answered', async () => {
    await raiseAlert('a2', 'action', { message: 'Click "Buy"', where, inView: false });
    expect(badgeNow()).toBe(true);
    expect(notifications.create).toHaveBeenCalledWith('ba-alert:a2', expect.objectContaining({ message: 'Click "Buy"', silent: true }));
    clearAlert('a2');
    expect(badgeNow()).toBe(false);
    expect(notifications.clear).toHaveBeenCalledWith('ba-alert:a2');
  });
  it('badge: no notification; silent: nothing', async () => {
    await raiseAlert('a3', 'step-limit', { message: 'm', where, inView: false });
    expect(badgeNow()).toBe(true);
    expect(notifications.create).not.toHaveBeenCalled();
    clearAlert('a3');
    stored = { interactions: { action: 'silent' } };
    setBadgePart.mockClear();
    await raiseAlert('a4', 'action', { message: 'm', where, inView: false });
    expect(setBadgePart).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
  });
  it('the badge stays while another still waits', async () => {
    await raiseAlert('b1', 'ask', { message: 'm', where, inView: false });
    await raiseAlert('b2', 'pick', { message: 'm', where, inView: false });
    clearAlert('b1');
    expect(badgeNow()).toBe(true);
    clearAlert('b2');
    expect(badgeNow()).toBe(false);
  });
  it('answered before its level was read: never raised', async () => {
    const raising = raiseAlert('c1', 'action', { message: 'm', where, inView: false });
    clearAlert('c1');
    await raising;
    expect(notifications.create).not.toHaveBeenCalled();
    expect(setBadgePart).not.toHaveBeenCalled();
  });
});

describe("a chat session's alerts", () => {
  const confirm = (id: string) => ({ type: 'confirm' as const, id, summary: 'Click', host: 'example.com' });
  const session = () => {
    const alerts = sessionAlerts(undefined);
    const questions = createQuestions((q: ReturnType<typeof confirm>) => alerts.sent(q), alerts.settled);
    return { alerts, questions };
  };

  it('none while its chat says it shows', async () => {
    const { alerts, questions } = session();
    alerts.view({ shown: true, windowId: 1 });
    void questions.ask((id) => confirm(id), false);
    await flush();
    expect(notifications.create).not.toHaveBeenCalled();
  });
  it('one while it does not, cleared once answered', async () => {
    const { alerts, questions } = session();
    alerts.view({ shown: false, windowId: 1 });
    let id = '';
    void questions.ask((qid) => confirm((id = qid)), false);
    await flush();
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(alertRaised(id)).toBe(true);
    questions.answer(id, 'confirm', true);
    expect(alertRaised(id)).toBe(false);
    expect(badgeNow()).toBe(false);
  });
  it('cleared too when the run stops and every question is denied', async () => {
    const { alerts, questions } = session();
    alerts.connected(false);
    let id = '';
    void questions.ask((qid) => confirm((id = qid)), false);
    await flush();
    expect(alertRaised(id)).toBe(true);
    questions.denyAll();
    expect(alertRaised(id)).toBe(false);
  });
  it('the step limit: a badge until the chat shows', async () => {
    const { alerts } = session();
    alerts.view({ shown: false });
    alerts.sent({ type: 'step-limit', steps: 30 });
    await flush();
    expect(badgeNow()).toBe(true);
    alerts.view({ shown: true });
    expect(badgeNow()).toBe(false);
  });
});

describe('what waits, for the toolbar popup', () => {
  const confirm = (id: string, more: Record<string, unknown> = {}) => ({ type: 'confirm' as const, id, summary: 'Click "Buy"', host: 'shop.example.com', ...more });
  const ids = () => waitingNow().map((w) => w.id);
  const changedTold = () => sendMessage.mock.calls.filter(([m]) => (m as { type: string }).type === WAITING_CHANGED).length;
  // What the tests before left waiting (never answered there).
  beforeEach(() => {
    for (const w of waitingNow()) clearAlert(w.id);
    sendMessage.mockClear();
  });

  it('listed whatever its level, and while its chat shows; gone once cleared, the popup told each time', async () => {
    stored = { interactions: { action: 'silent' } };
    await raiseAlert('w1', 'action', { message: 'Click "Buy" (shop.example.com)', where, inView: false });
    await raiseAlert('w2', 'ask', { message: 'Which one?', where, inView: true, from: 'Researcher' });
    expect(alertRaised('w1')).toBe(false);
    expect(waitingNow()).toEqual([
      expect.objectContaining({ id: 'w1', kind: 'action', message: 'Click "Buy" (shop.example.com)', answerable: false }),
      { id: 'w2', kind: 'ask', message: 'Which one?', from: 'Researcher', answerable: false, at: expect.any(Number) },
    ]);
    expect(changedTold()).toBe(2);
    clearAlert('w1');
    clearAlert('w2');
    expect(ids()).toEqual([]);
    expect(changedTold()).toBe(4);
    clearAlert('w2'); // already gone: nothing told
    expect(changedTold()).toBe(4);
  });
  it("an action of a chat's session: Allow this once or Deny from the popup settles its question, then it leaves", async () => {
    const answered = vi.fn();
    const alerts = sessionAlerts(undefined, { answer: answered });
    const questions = createQuestions((q: ReturnType<typeof confirm>) => alerts.sent(q), alerts.settled);
    alerts.view({ shown: false, windowId: 1 });
    let id = '';
    const reply = questions.ask((qid) => confirm((id = qid), { agent: 'Shopper' }), 'fallback');
    await flush();
    expect(waitingNow()).toEqual([expect.objectContaining({ id, kind: 'action', from: 'Shopper', answerable: true })]);
    expect(answerWaiting(id, true)).toBe(true);
    expect(answered).toHaveBeenCalledWith(id, true);
    questions.answer(id, 'confirm', { decision: 'allow' }); // as the session does with it
    expect(await reply).toEqual({ decision: 'allow' });
    expect(ids()).toEqual([]);
    expect(answerWaiting(id, true)).toBe(false); // gone: nothing to answer
  });
  it('not answerable there: an action asked again over edits, or any other kind', async () => {
    const alerts = sessionAlerts(undefined, { answer: vi.fn() });
    alerts.view({ shown: false });
    alerts.sent(confirm('e1', { problem: 'Not saved', edited: { a: 'b' } }));
    alerts.sent({ type: 'access', id: 'e2', permission: 'tabs', reason: 'r' } as never);
    alerts.sent({ type: 'more-steps', id: 'e3', agent: 'Researcher', steps: 15 });
    await flush();
    expect(waitingNow().map((w) => [w.id, w.answerable])).toEqual([['e1', false], ['e2', false], ['e3', false]]);
    expect(answerWaiting('e1', true)).toBe(false);
    for (const id of ['e1', 'e2', 'e3']) alerts.settled(id);
  });
  it("the step limit is listed until the chat shows; a chat's session without a way to answer lists its actions unanswerable", async () => {
    const alerts = sessionAlerts(undefined);
    alerts.view({ shown: false });
    alerts.sent({ type: 'step-limit', steps: 30 });
    alerts.sent(confirm('s1'));
    await flush();
    expect(waitingNow().map((w) => [w.kind, w.answerable])).toEqual([['step-limit', false], ['action', false]]);
    alerts.view({ shown: true });
    alerts.settled('s1');
    expect(ids()).toEqual([]);
  });

  describe('its messages', () => {
    listenAlerts();
    const popup = { url: '/popup.html' };
    const page = { url: 'https://example.com/', tab: { id: 3 } };
    const ask = async (m: unknown, sender: typeof popup | typeof page) => {
      let reply: unknown;
      const respond = (r: unknown) => void (reply = r);
      const async = onMessage.emit(m, sender, respond).some((r) => r === true);
      if (async) await flush();
      return reply;
    };

    it("from the extension's pages only: a page's content script neither lists, answers nor opens", async () => {
      const answer = vi.fn();
      await raiseAlert('m1', 'action', { message: 'm', where: { tabId: 5, windowId: 7 }, inView: false, answer });
      expect(await ask({ type: WAITING_LIST }, page)).toBeUndefined();
      expect(await ask({ type: WAITING_ANSWER, id: 'm1', allow: true }, page)).toBeUndefined();
      expect(await ask({ type: WAITING_OPEN, id: 'm1' }, page)).toEqual({ shown: false });
      expect(answer).not.toHaveBeenCalled();
      expect(tabs.update).not.toHaveBeenCalled();
      expect(await ask({ type: WAITING_LIST }, popup)).toEqual({ items: [expect.objectContaining({ id: 'm1', answerable: true })] });
      expect(await ask({ type: WAITING_ANSWER, id: 'm1', allow: false }, popup)).toEqual({ answered: true });
      expect(answer).toHaveBeenCalledWith(false);
      clearAlert('m1');
    });
    it('only `true` allows; one unknown is not answered', async () => {
      const answer = vi.fn();
      await raiseAlert('m2', 'action', { message: 'm', where, inView: false, answer });
      await ask({ type: WAITING_ANSWER, id: 'm2', allow: 'yes' }, popup);
      expect(answer).toHaveBeenCalledWith(false);
      expect(await ask({ type: WAITING_ANSWER, id: 'nope', allow: true }, popup)).toEqual({ answered: false });
      clearAlert('m2');
    });
    it('Open shows the chat that waits: its tab and window, and its side panel where it is one', async () => {
      await raiseAlert('m3', 'ask', { message: 'm', where: { tabId: 5, windowId: 7, sidePanel: true }, inView: false });
      expect(await ask({ type: WAITING_OPEN, id: 'm3' }, popup)).toEqual({ shown: true });
      expect(tabs.update).toHaveBeenCalledWith(5, { active: true });
      expect(windows.update).toHaveBeenCalledWith(7, { focused: true });
      expect(showChat).toHaveBeenCalledWith({ id: 5, windowId: 7 }, 'alert');
      clearAlert('m3');
      expect(await ask({ type: WAITING_OPEN, id: 'm3' }, popup)).toEqual({ shown: false });
    });
  });
});
