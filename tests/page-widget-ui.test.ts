// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from './fakes/browser';
import { pageBrowser, pageGlobals, settle } from './fakes/panel';
import type { WidgetActionInfo } from '../src/widget/protocol';

// The page widget's UI (entrypoints/page-widget, widget/ui) on a page, over a fake background: the
// bubble is built in a closed shadow root where the page has actions, unfolds them under the pointer,
// runs one only on the user's own click and shows its reply in its card, and hides and shows again on
// the site (the shortcut, Settings → Bubble from another page).
pageGlobals();
const storage = fakeStorage();
const fake = pageBrowser(storage);
vi.mock('wxt/browser', () => ({ browser: fake.browser }));
// A content script's entry is wrapped by WXT's global defineUnlistedScript: here, the function itself.
vi.stubGlobal('defineUnlistedScript', (main: () => void) => main);

// jsdom cannot make the user's own input (isTrusted): the widget's listeners, wrapped here, see the
// events a test marks as the user's (`asUser`) as trusted; any other, as a page's script made it.
const byUser = new WeakSet<Event>();
const wrapped = new WeakMap<object, EventListener>();
const add = EventTarget.prototype.addEventListener;
const remove = EventTarget.prototype.removeEventListener;
EventTarget.prototype.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
  if (!listener) return;
  const call = typeof listener === 'function' ? listener : (e: Event) => listener.handleEvent(e);
  const trusting = (e: Event) => call.call(this, byUser.has(e) ? new Proxy(e, { get: (t, p) => (p === 'isTrusted' ? true : typeof Reflect.get(t, p) === 'function' ? Reflect.get(t, p).bind(t) : Reflect.get(t, p)) }) : e);
  wrapped.set(listener, trusting);
  add.call(this, type, trusting, options);
};
EventTarget.prototype.removeEventListener = function (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
  if (listener) remove.call(this, type, wrapped.get(listener) ?? (listener as EventListener), options);
};
const asUser = (target: EventTarget, event: Event) => {
  byUser.add(event);
  target.dispatchEvent(event);
};

// What the widget leaves in the page: the storage listeners it adds (all of them removed after each
// test, so that a widget of a test before does not answer this one's changes), and the page watchers
// (MutationObserver) still observing.
const storageListeners = new Set<unknown>();
const addStorage = storage.onChanged.addListener;
const removeStorage = storage.onChanged.removeListener;
storage.onChanged.addListener = (l) => (storageListeners.add(l), addStorage(l));
storage.onChanged.removeListener = (l) => (storageListeners.delete(l), removeStorage(l));
const observing = new Set<MutationObserver>();
globalThis.MutationObserver = class extends MutationObserver {
  override observe(target: Node, options?: MutationObserverInit) {
    observing.add(this);
    super.observe(target, options);
  }
  override disconnect() {
    observing.delete(this);
    super.disconnect();
  }
};

// The shadow roots the widget makes, kept as the browser would show them to the user.
const roots: ShadowRoot[] = [];
const attach = Element.prototype.attachShadow;
Element.prototype.attachShadow = function (init: ShadowRootInit) {
  const root = attach.call(this, init);
  roots.push(root);
  return root;
};

const { FRAME_STARTED, FRAME_TICKET, WIDGET_ACTIONS, WIDGET_FLOAT, WIDGET_FLOATING, WIDGET_FOLDED, WIDGET_OPEN_CHAT, WIDGET_PLACE, WIDGET_PLACE_NOW, WIDGET_PLACES, WIDGET_RUN, WIDGET_TOGGLE } = await import('../src/widget/protocol');
const { changePlace } = await import('../src/widget/places');
const { pageValueHandlers, placesChangedOn } = await import('../src/background/page-values');
const { PAGE_VALUES_CHANGED } = await import('../src/core/protocol');
const { WIDGET_SETTINGS_KEY } = await import('../src/storage/keys');
const { FRAME_START_MS } = await import('../src/widget/ui/floating-chat');
const { default: widget } = (await import('../src/entrypoints/page-widget')) as unknown as { default: () => void };

const summarize: WidgetActionInfo = { id: 'a1', name: 'Summarize', icon: '📝', input: 'none' };
let actions: WidgetActionInfo[] = [];
let ticket: string | undefined = 'b'.repeat(64);
let frameStarted = true; // whether the chat's frame redeemed its ticket (not in a page its server sandboxed)
// The background: the page's actions, the widget's settings and its place on the site (as the background
// answers them: background/page-values), and a ticket for the chat's frame.
const fromThisPage = { tab: { id: 1, url: location.href }, frameId: 0, url: location.href };
fake.sendMessage.mockImplementation(async (msg: unknown) => {
  const m = msg as { type: string };
  if (m.type === WIDGET_ACTIONS) return { actions };
  if (m.type === FRAME_TICKET) return ticket ? { ticket } : undefined;
  if (m.type === FRAME_STARTED) return { started: frameStarted };
  if (Object.hasOwn(pageValueHandlers, m.type)) return pageValueHandlers[m.type as keyof typeof pageValueHandlers](msg as never, fromThisPage as never);
  return undefined;
});
// And what it tells the page's tab when those change (background/page-values tellPagesOfChanges), heard
// by the storage itself here: not one of the widget's listeners, which are all removed after each test.
addStorage((changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => {
  if (area !== 'local') return;
  const changed = [
    ...(WIDGET_SETTINGS_KEY in changes ? ['widgetSettings'] : []),
    ...('pageActions' in changes ? ['widgetActions'] : []),
    ...(WIDGET_PLACES in changes && placesChangedOn(changes[WIDGET_PLACES]!).includes(location.host) ? ['widgetPlace'] : []),
  ];
  if (changed.length) void fake.runtime.onMessage.emit({ type: PAGE_VALUES_CHANGED, changed }, {}, () => undefined);
});
const site = location.host;
const host = () => document.querySelector<HTMLElement>('html > :not(head):not(body)');
const hosts = () => [...document.querySelectorAll<HTMLElement>('html > :not(head):not(body)')];
const root = () => roots.at(-1)!;
async function load() {
  widget();
  await settle(20);
}
const tellWidget = (msg: object) => Promise.all(fake.runtime.onMessage.emit(msg, {}, () => undefined));

beforeEach(() => {
  storage.reset();
  actions = [summarize];
  ticket = 'b'.repeat(64);
});
afterEach(() => {
  for (const h of hosts()) h.remove();
  fake.runtime.onMessage.listeners.clear(); // the widget of the page before
  for (const l of storageListeners) storage.onChanged.removeListener(l as never);
  observing.clear();
  fake.sendMessage.mockClear();
  document.body.replaceChildren();
  delete window.__browserAgentWidget;
  vi.useRealTimers();
});

describe('the page widget', () => {
  it('is built in a closed shadow root where the page has actions', async () => {
    await load();
    const el = host()!;
    expect(el).not.toBeNull();
    expect(el.shadowRoot).toBeNull(); // closed: the page cannot reach inside
    expect(root().mode).toBe('closed');
    expect(root().querySelector('[role="button"][aria-label="Agent"]')).not.toBeNull();
    expect([...root().querySelectorAll('.menu button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Summarize', 'Open the chat here', 'Hide on this site']);
    expect(root().querySelector('.menu button[aria-label="Hide on this site"]')!.getAttribute('title')).toMatch(/nothing of the bubble runs here, not even its actions on page load/);
  });

  it('lays its actions out as Settings → Bubble → Actions says: by default square, in a column, icons, large', async () => {
    await load();
    const menu = root().querySelector<HTMLElement>('.menu')!;
    expect({ ...menu.dataset }).toEqual({ shape: 'square', layout: 'column', labels: 'icon', size: 'large' });
    expect(menu.classList.contains('up')).toBe(true); // the bubble starts at the bottom right
    expect([...menu.querySelectorAll('.act-name')].map((n) => n.textContent)).toEqual(['Summarize', 'Chat here']);
    await storage.local.set({ widgetSettings: { appearance: { actionsShape: 'circle', actionsLayout: 'arc', actionsLabels: 'name', actionsSize: 'small' } } });
    await settle(20);
    expect({ ...menu.dataset }).toEqual({ shape: 'circle', layout: 'arc', labels: 'icon', size: 'small' });
    const [first] = [...menu.querySelectorAll<HTMLElement>('.act')];
    expect(first!.style.getPropertyValue('--dx')).toBe('0px');
    expect(parseFloat(first!.style.getPropertyValue('--dy'))).toBeLessThan(0); // upward, toward the top first
  });

  it('none on a page without actions', async () => {
    actions = [];
    await load();
    expect(host()).toBeNull();
  });

  it('unfolds its actions while the pointer rests on it, and folds them once it leaves', async () => {
    await load();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const menu = root().querySelector<HTMLElement>('.menu')!;
    expect(menu.hidden).toBe(true);
    host()!.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(150);
    expect(menu.hidden).toBe(false);
    host()!.dispatchEvent(new Event('pointerleave'));
    vi.advanceTimersByTime(400);
    expect(menu.hidden).toBe(true);
  });

  it("runs an action on the user's click, not on a page's, and shows its reply in its card", async () => {
    await load();
    const button = root().querySelector<HTMLButtonElement>('.menu button[aria-label="Summarize"]')!;
    button.click(); // a page's script
    await settle();
    expect(fake.port(WIDGET_RUN)).toBeUndefined();
    asUser(button, new MouseEvent('click', { bubbles: true }));
    await settle();
    const port = fake.port(WIDGET_RUN)!;
    expect(port.posted).toEqual([expect.objectContaining({ type: WIDGET_RUN, id: 'a1', input: '' })]);
    const pop = root().querySelector<HTMLElement>('.pop')!;
    expect(pop.hidden).toBe(false);
    expect(pop.textContent).toContain('Running…');
    port.send({ type: 'delta', kind: 'text', text: 'Three points' });
    expect(pop.textContent).toContain('Three points');
    port.send({ type: 'reply', reply: { outputs: [{ label: 'Summary', lines: [{ text: 'Free shipping over 50' }, { text: 'Returns in 30 days' }] }] } });
    await settle();
    expect([...pop.querySelectorAll('.box li')].map((li) => li.textContent)).toEqual(['Free shipping over 50', 'Returns in 30 days']);
    expect(pop.querySelector('.box-label')!.textContent).toBe('Summary');
  });

  it('an error from the background shows in the card', async () => {
    await load();
    asUser(root().querySelector('.menu button[aria-label="Summarize"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    fake.port(WIDGET_RUN)!.send({ type: 'reply', reply: { error: 'The provider did not answer.' } });
    await settle();
    expect(root().querySelector('.pop .error')!.textContent).toBe('The provider did not answer.');
  });

  it("hidden on the site by the shortcut: nothing of it stays, kept for the site; a page's click on ✕ hides nothing", async () => {
    await load();
    root().querySelector<HTMLButtonElement>('.menu button[aria-label="Hide on this site"]')!.click(); // a page's script
    await settle();
    expect(host()!.style.display).toBe('');
    await tellWidget({ type: WIDGET_TOGGLE });
    await settle();
    expect(host()).toBeNull();
    expect((storage.local.data[WIDGET_PLACES] as Record<string, { hidden?: boolean }>)[site]!.hidden).toBe(true);
    expect(fake.runtime.onMessage.listeners.size).toBe(0); // the shortcut comes back through the background
    expect(storageListeners.size).toBe(0);
    expect(window.__browserAgentWidget).toBe(false); // the background may put it here again
  });
});

// Hidden on a site with its ✕: nothing of the bubble loads there, until it is called back (the
// background then puts the widget into the page again, as it does here with `widget()`).
describe('the page widget hidden on the site', () => {
  const counter: WidgetActionInfo = { id: 'w1', name: 'Comments', input: 'none', load: true, reads: { n: '{{selector:.count}}' } };
  const runs = () => fake.ports.filter((p) => p.name === WIDGET_RUN);
  // Besides its place: a page loaded there asks for it, and nothing else.
  const asked = () => fake.sendMessage.mock.calls.map(([m]) => (m as { type: string }).type).filter((t) => t !== WIDGET_PLACE && t !== WIDGET_PLACE_NOW);
  const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  beforeEach(() => {
    fake.ports.length = 0;
    document.body.innerHTML = '<span class="count">3</span>';
    actions = [counter, summarize];
  });

  it.each([
    ['as this build keeps it', { hidden: true }],
    ["as an older build keeps it, with its other fields", { x: 40, y: 60, pinned: true, width: 320, height: 240, chat: { x: 1, y: 2, width: 400, height: 500 }, hidden: true }],
  ])('a page loaded there builds nothing, asks nothing and runs no action (%s)', async (_, place) => {
    await changePlace(site, place);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    widget();
    await tick(15 * 60_000);
    document.body.append('more of the page');
    await tick(15 * 60_000);
    expect(hosts()).toEqual([]);
    expect(asked()).toEqual([]);
    expect(runs()).toEqual([]);
    expect(fake.runtime.onMessage.listeners.size).toBe(0);
    expect(storageListeners.size).toBe(0);
    expect(observing.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(window.__browserAgentWidget).toBe(false);
  });

  it("hidden with its ✕ on an open page: the watched action in flight is stopped, and nothing of it is left", async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    widget();
    await tick(20);
    expect(observing.size).toBe(1); // waiting for the page's values as they change
    await tick(1000);
    const run = runs()[0]!;
    expect(run.posted).toEqual([expect.objectContaining({ type: WIDGET_RUN, id: 'w1' })]);
    expect(run.disconnected).toBe(false);
    asUser(root().querySelector('.menu button[aria-label="Hide on this site"]')!, new MouseEvent('click', { bubbles: true }));
    await tick(0);
    expect(run.disconnected).toBe(true); // the background's run is aborted with its port
    expect(hosts()).toEqual([]);
    expect(observing.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(fake.runtime.onMessage.listeners.size).toBe(0);
    expect(storageListeners.size).toBe(0);
    fake.sendMessage.mockClear();
    document.querySelector('.count')!.textContent = '4';
    history.pushState({}, '', '/another-page');
    await tick(15 * 60_000);
    expect(asked()).toEqual([]);
    expect(runs()).toEqual([run]);
    history.pushState({}, '', '/');
  });

  it('called back, it starts as on a fresh page: its on-load actions run once', async () => {
    await changePlace(site, { hidden: true });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    widget();
    await tick(5000);
    expect(runs()).toEqual([]);
    await changePlace(site, { hidden: false }); // Settings → Bubble's Show, or the shortcut, in the background
    widget(); // which puts the widget into the site's open tabs
    await tick(20);
    expect(host()!.style.display).toBe('');
    await tick(1000);
    expect(runs()).toHaveLength(1);
    runs()[0]!.send({ type: 'reply', reply: { badge: '3', outputs: [] } });
    await tick(10 * 60_000);
    expect(runs()).toHaveLength(1);
    expect(root().querySelector('.count')!.textContent).toBe('3');
  });

  it('hidden from another tab of the site, or Settings → Bubble: there and then, nothing of it is left', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    widget();
    await tick(1020);
    runs()[0]!.send({ type: 'reply', reply: { badge: '3', outputs: [] } });
    await changePlace(site, { hidden: true }); // from another tab of the site
    await tick(0);
    expect(hosts()).toEqual([]);
    expect(fake.runtime.onMessage.listeners.size).toBe(0);
  });

  it('a chat floating on the page stays, unfolded, until it is closed: then the rest goes', async () => {
    await load();
    asUser(root().querySelector('.menu button[aria-label="Open the chat here"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(hosts()).toHaveLength(2);
    const chatRoot = root();
    expect(chatRoot.querySelector('iframe')).not.toBeNull();
    asUser(chatRoot.querySelector('button[aria-label^="Fold it"]')!, new MouseEvent('click', { bubbles: true }));
    await tellWidget({ type: WIDGET_TOGGLE });
    await settle();
    const [chat] = hosts();
    expect(hosts()).toHaveLength(1); // the bubble went
    expect(chat!.style.display).toBe('block'); // unfolded: no bubble to bring it back
    fake.sendMessage.mockClear();
    await settle(1100);
    expect(asked()).toEqual([]); // its actions are not asked any more
    asUser(chatRoot.querySelector('button[aria-label^="Close it"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(hosts()).toEqual([]);
    expect(fake.runtime.onMessage.listeners.size).toBe(0);
    expect(storageListeners.size).toBe(0);
  });

  it("asks the background for a ticket before it builds the chat's frame, and puts it in the fragment", async () => {
    await load();
    fake.sendMessage.mockClear();
    asUser(root().querySelector('.menu button[aria-label="Open the chat here"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    const types = fake.sendMessage.mock.calls.map(([m]) => (m as { type: string }).type);
    expect(types.indexOf(FRAME_TICKET)).toBeGreaterThanOrEqual(0);
    expect(types.indexOf(FRAME_TICKET)).toBeLessThan(types.indexOf(WIDGET_FLOATING));
    const src = root().querySelector('iframe')!.getAttribute('src')!;
    expect(new URL(src).pathname).toBe('/floating.html'); // the only page a web page can load
    expect(new URL(src).search).toBe('');
    expect(new URL(src).hash).toBe(`#ticket=${ticket}`);
  });

  it('folded, by its bar or the shortcut, it tells the chat (its dictation stops); shown again, it does not', async () => {
    await load();
    asUser(root().querySelector('.menu button[aria-label="Open the chat here"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    const chatRoot = root();
    const folds = () => fake.sendMessage.mock.calls.filter(([m]) => (m as { type: string }).type === WIDGET_FOLDED).length;
    fake.sendMessage.mockClear();
    asUser(chatRoot.querySelector('button[aria-label^="Fold it"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(folds()).toBe(1);
    await tellWidget({ type: WIDGET_FLOAT, toggle: true }); // shown again
    await settle();
    expect(folds()).toBe(1);
    await tellWidget({ type: WIDGET_FLOAT, toggle: true }); // folded
    await settle();
    expect(folds()).toBe(2);
  });

  it('builds no frame without a ticket', async () => {
    ticket = undefined;
    await load();
    fake.sendMessage.mockClear();
    asUser(root().querySelector('.menu button[aria-label="Open the chat here"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(hosts()).toHaveLength(1); // the bubble alone
    expect(roots.filter((r) => r.host.isConnected).flatMap((r) => [...r.querySelectorAll('iframe')])).toEqual([]);
    expect(fake.sendMessage.mock.calls.map(([m]) => (m as { type: string }).type)).not.toContain(WIDGET_FLOATING);
  });

  it('floating the chat there calls the bubble back', async () => {
    await load();
    asUser(root().querySelector('.menu button[aria-label="Open the chat here"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    await tellWidget({ type: WIDGET_TOGGLE }); // hidden, the chat stays
    await settle();
    await tellWidget({ type: WIDGET_FLOAT });
    await settle();
    expect((storage.local.data[WIDGET_PLACES] as Record<string, { hidden?: boolean }>)[site]!.hidden).toBe(false);
    expect(hosts()).toHaveLength(2); // the bubble back beside the chat
  });
});

// A page its server sandboxed (an API's answer shown as a page) sandboxes its frames too: the chat's
// page runs nothing in its frame, so its ticket is never redeemed. The widget finds out a moment after
// the frame loaded, says so in its place, and from then on opens the chat in the side panel.
describe('the page widget on a page whose frames run nothing', () => {
  const frames = () => roots.filter((r) => r.host.isConnected).flatMap((r) => [...r.querySelectorAll('iframe')]);
  const sent = (type: string) => fake.sendMessage.mock.calls.map(([m]) => m as { type: string; open?: boolean; floating?: boolean }).filter((m) => m.type === type);
  const floatHere = async () => {
    await load();
    asUser(root().querySelector('.menu button[aria-label="Open the chat here"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    frames()[0]!.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(FRAME_START_MS);
    vi.useRealTimers();
    await settle();
  };
  afterEach(() => {
    vi.useRealTimers();
    frameStarted = true;
  });

  it('leaves a frame that started as it is', async () => {
    await floatHere();
    expect(frames()).toHaveLength(1);
    expect(root().querySelector('.blocked')).toBeNull();
  });

  it('says so in the place of a frame that did not start, and the bubble opens the chat in the side panel', async () => {
    frameStarted = false;
    await floatHere();
    expect(frames()).toEqual([]);
    const chat = roots.findLast((r) => r.host.isConnected && r.querySelector('.floating-bar'))!;
    expect(chat.querySelector('.blocked p')!.textContent).toContain('does not let the chat float');
    expect(sent(WIDGET_FLOATING).at(-1)).toEqual({ type: WIDGET_FLOATING, open: false, blocked: true }); // not opened again after a reload; nor floated there: what opens the chat goes elsewhere
    expect(chat.querySelector<HTMLButtonElement>('button[aria-label="Open in the side panel"]')!.disabled).toBe(true); // nothing to move
    const menu = roots.find((r) => r.host.isConnected && r.querySelector('.menu'))!;
    expect(menu.querySelector('.menu button[aria-label="Open the chat here"]')).toBeNull();
    expect(menu.querySelector<HTMLButtonElement>('.menu button[aria-label="Open the chat"]')!.title).toContain('in the side panel');
    fake.sendMessage.mockClear();
    asUser(chat.querySelector('.blocked-open')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(hosts()).toHaveLength(1); // the frame's box went
    expect(sent(WIDGET_OPEN_CHAT)).toEqual([{ type: WIDGET_OPEN_CHAT }]); // not floating: the background opens the side panel
  });
});

// Where the chat cannot float (Firefox frames an extension page without the APIs the chat needs), the
// extension tells the page so (its settings copy: noFloating): the page never frames the chat, and what
// opens it there asks the background, which opens it full screen in a tab (background/widget-host).
describe('the page widget where the chat cannot float', () => {
  const ask: WidgetActionInfo = { id: 'a2', name: 'Ask', icon: '❓', input: 'none', openChat: true };
  const frames = () => roots.filter((r) => r.host.isConnected).flatMap((r) => [...r.querySelectorAll('iframe')]);
  const opens = () => fake.sendMessage.mock.calls.map(([m]) => m as { type: string; floating?: boolean }).filter((m) => m.type === WIDGET_OPEN_CHAT);
  beforeEach(async () => {
    await storage.local.set({ widgetSettings: { chatWindow: { opens: 'floating' }, noFloating: true } });
  });

  it('its chat button opens the chat full screen, never a frame', async () => {
    await load();
    const chat = root().querySelector<HTMLButtonElement>('.menu button[aria-label="Open the chat"]')!;
    expect(chat.title).toBe('Open the chat full screen in a tab');
    expect(chat.textContent).toContain('Chat');
    asUser(chat, new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(frames()).toEqual([]);
    expect(hosts()).toHaveLength(1);
    expect(opens()).toEqual([{ type: WIDGET_OPEN_CHAT }]);
  });

  it('the bubble opens it so too, though the settings saved "floating"', async () => {
    await load();
    asUser(root().querySelector('[role="button"][aria-label="Agent"]')!, new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(frames()).toEqual([]);
    expect(opens()).toEqual([{ type: WIDGET_OPEN_CHAT }]);
  });

  it('an action that opens the chat sends its message there, not to a chat floating here', async () => {
    actions = [summarize, ask];
    await load();
    asUser(root().querySelector('.menu button[aria-label="Ask"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(frames()).toEqual([]);
    expect(opens()).toEqual([{ type: WIDGET_OPEN_CHAT, action: { id: 'a2', input: '', reads: {} } }]);
  });

  it('the extension asking it to float the chat (the shortcut, the side panel) gets no frame', async () => {
    await load();
    // The widget's answers, as the background gets them (onRuntime answers through sendResponse).
    const answers = async (msg: object) => {
      const got: unknown[] = [];
      await Promise.all(fake.runtime.onMessage.emit(msg, {}, (r: unknown) => void got.push(r)));
      await settle();
      return got.filter(Boolean);
    };
    expect(await answers({ type: WIDGET_FLOAT })).toEqual([{ floated: false }]);
    expect(await answers({ type: WIDGET_FLOAT, toggle: true })).toEqual([{ floated: false }]);
    await settle();
    expect(frames()).toEqual([]);
  });

});

// The extension reloaded or updated under an open page (fakes/panel cutOff): the copy of the widget left
// there can no longer reach it, and every call it makes into it throws "Extension context invalidated".
// It leaves the page without a word; only what the user starts themself says that no answer came.
describe('the page widget cut off from the extension', () => {
  const counter: WidgetActionInfo = { id: 'w1', name: 'Comments', input: 'none', load: true, reads: { n: '{{selector:.count}}' } };
  const runs = () => fake.ports.filter((p) => p.name === WIDGET_RUN);
  const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  // What would show on the extension's card: errors no one caught, in a listener, a timer or a promise.
  const uncaught: string[] = [];
  const onError = (e: ErrorEvent) => (e.preventDefault(), uncaught.push(e.message));
  const onThrown = (e: unknown) => void uncaught.push(String(e));
  let revive: (() => void) | undefined;
  beforeEach(() => {
    fake.ports.length = 0;
    uncaught.length = 0;
    document.body.innerHTML = '<span class="count">3</span>';
    actions = [counter, summarize];
    window.addEventListener('error', onError);
    process.on('uncaughtException', onThrown);
    process.on('unhandledRejection', onThrown);
  });
  afterEach(() => {
    revive?.();
    revive = undefined;
    window.removeEventListener('error', onError);
    process.off('uncaughtException', onThrown);
    process.off('unhandledRejection', onThrown);
  });
  const gone = () => {
    expect(hosts()).toEqual([]);
    expect(observing.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(window.__browserAgentWidget).toBe(false); // the new extension's copy may start
  };

  it('leaves the page quietly, though its on-load actions ran before: their ports are not touched again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    widget();
    await tick(1020);
    runs()[0]!.send({ type: 'reply', reply: { badge: '3', outputs: [] } });
    await tick(0);
    expect(root().querySelector('.count')!.textContent).toBe('3');
    revive = fake.cutOff();
    await tick(1000); // its watch notices
    gone();
    vi.useRealTimers();
    await settle();
    expect(uncaught).toEqual([]);
  });

  it('leaves the page quietly with an on-load action and a card run still going', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    widget();
    await tick(1020);
    asUser(root().querySelector('.menu button[aria-label="Summarize"]')!, new MouseEvent('click', { bubbles: true }));
    await tick(0);
    expect(runs()).toHaveLength(2); // neither answered
    revive = fake.cutOff();
    await tick(1000);
    gone();
    vi.useRealTimers();
    await settle();
    expect(uncaught).toEqual([]);
  });

  it('before it notices: the bubble, folding the chat and hiding it throw nothing', async () => {
    await load();
    asUser(root().querySelector('.menu button[aria-label="Open the chat here"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    const bar = roots.findLast((r) => r.querySelector('.floating-bar'))!;
    const bubble = roots.findLast((r) => r.querySelector('.bubble'))!;
    revive = fake.cutOff();
    asUser(bar.querySelector('button[aria-label^="Fold it"]')!, new MouseEvent('click', { bubbles: true }));
    asUser(bubble.querySelector('.bubble')!, new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    asUser(bar.querySelector('button[aria-label^="Close it"]')!, new MouseEvent('click', { bubbles: true }));
    asUser(bubble.querySelector('.menu button[aria-label="Hide on this site"]')!, new MouseEvent('click', { bubbles: true }));
    await settle(30);
    expect(hosts()).toEqual([]);
    expect(uncaught).toEqual([]);
  });

  it('an action the user runs says that no answer came', async () => {
    await load();
    revive = fake.cutOff();
    asUser(root().querySelector('.menu button[aria-label="Summarize"]')!, new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(root().querySelector('.pop .error')!.textContent).toContain('No answer from the extension: it may have been reloaded.');
    expect(uncaught).toEqual([]);
  });
});
