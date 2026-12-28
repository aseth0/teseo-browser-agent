// @vitest-environment jsdom
// What a web page's scripts read, served by the background (background/page-values): storage.local closed
// to them where the browser can, their values by message (the site always the one the browser says the
// message comes from, never one the page names), a place's change checked, and the tabs told of changes.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeEvent, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
const onMessage = fakeEvent<(msg: unknown, sender: unknown, reply: (r: unknown) => void) => unknown>();
const sendMessage = vi.fn(async (_m: unknown): Promise<unknown> => undefined);
const tabsSend = vi.fn(async (_id: number, _m: unknown): Promise<unknown> => undefined);
let openTabs: { id?: number; url?: string }[] = [];
vi.mock('wxt/browser', () => ({
  browser: fakeBrowser(storage, {
    runtime: { id: 'ext', getURL: (p: string) => `chrome-extension://ext${p}`, sendMessage, onMessage },
    tabs: { query: async () => openTabs.map((t) => ({ ...t })), sendMessage: tabsSend },
  }),
}));

const { closeStorageToPages, pageValueHandlers, placePatch, placesChangedOn, servePageValues, tellPagesOfChanges } = await import('../src/background/page-values');
const { PAGE_KEYS, PAGE_VALUES_CHANGED } = await import('../src/core/protocol');
const { PAGE_KEYS_KEY, WIDGET_SETTINGS_KEY } = await import('../src/storage/keys');
const { ACTIONS_KEY, WIDGET_PLACE, WIDGET_PLACE_NOW, WIDGET_PLACES, WIDGET_SETTINGS } = await import('../src/widget/protocol');
const { askedKeys } = await import('../src/shortcuts/asked');
const { listenKeysSetHere } = await import('../src/shortcuts/listen');

const shop = { tab: { id: 7, url: 'https://shop.example.com/cart' }, frameId: 0, url: 'https://shop.example.com/cart' };
const shopFrame = { tab: { id: 7, url: 'https://shop.example.com/cart' }, frameId: 3, url: 'https://ads.example.test/frame' };
const extensionPage = { url: 'chrome-extension://ext/options.html' };
const nowhere = { url: 'https://shop.example.com/' }; // no tab: not a page's script
type Handler = (msg: unknown, sender: unknown) => Promise<unknown> | undefined;
const answer = (type: keyof typeof pageValueHandlers, msg: object, sender: object) => (pageValueHandlers[type] as Handler)({ type, ...msg }, sender);
const settled = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  storage.reset();
  sendMessage.mockReset();
  tabsSend.mockReset();
  openTabs = [];
});
afterEach(() => vi.restoreAllMocks());

describe('storage.local closed to content scripts', () => {
  it('where the browser can (Chromium): to trusted contexts only', async () => {
    const setAccessLevel = vi.fn(async () => undefined);
    expect(await closeStorageToPages({ setAccessLevel })).toBe(true);
    expect(setAccessLevel).toHaveBeenCalledWith({ accessLevel: 'TRUSTED_CONTEXTS' });
  });
  it('where it cannot (Firefox has no setAccessLevel): left as it is, nothing thrown', async () => {
    expect(await closeStorageToPages({})).toBe(false);
    expect(await closeStorageToPages(storage.local as never)).toBe(false);
  });
  it('refused by the browser: logged, never thrown', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await closeStorageToPages({ setAccessLevel: async () => Promise.reject(new Error('no')) })).toBe(false);
    expect(error).toHaveBeenCalled();
  });
});

describe("the widget's settings", () => {
  it("to a page's top frame", async () => {
    storage.local.data[WIDGET_SETTINGS_KEY] = { appearance: { theme: 'dark' }, noFloating: true };
    expect(await answer(WIDGET_SETTINGS, {}, shop)).toEqual({ settings: { appearance: { theme: 'dark' }, noFloating: true } });
  });
  it('none kept yet: none', async () => {
    expect(await answer(WIDGET_SETTINGS, {}, shop)).toEqual({});
  });
  it('to no frame inside the page, nor a sender without a tab', () => {
    expect(answer(WIDGET_SETTINGS, {}, shopFrame)).toBeUndefined();
    expect(answer(WIDGET_SETTINGS, {}, nowhere)).toBeUndefined();
  });
});

describe("the widget's place", () => {
  beforeEach(() => {
    storage.local.data[WIDGET_PLACES] = { 'shop.example.com': { x: 10, y: 20 }, 'bank.example.com': { x: 1, hidden: true } };
  });

  it("only its own site's, the one the browser says, whatever the page names", async () => {
    expect(await answer(WIDGET_PLACE_NOW, { site: 'bank.example.com' }, shop)).toEqual({ place: { x: 10, y: 20 } });
    expect(await answer(WIDGET_PLACE_NOW, {}, { ...shop, url: 'https://new.example.com/', tab: { id: 8, url: 'https://new.example.com/' } })).toEqual({ place: {} });
    expect(answer(WIDGET_PLACE_NOW, {}, shopFrame)).toBeUndefined();
  });

  it("changed for its own site, never the one the page names", async () => {
    expect(await answer(WIDGET_PLACE, { site: 'bank.example.com', patch: { hidden: true } }, shop)).toEqual({ x: 10, y: 20, hidden: true });
    expect(storage.local.data[WIDGET_PLACES]).toEqual({ 'shop.example.com': { x: 10, y: 20, hidden: true }, 'bank.example.com': { x: 1, hidden: true } });
  });

  it('several changes at once: none lost', async () => {
    await Promise.all([answer(WIDGET_PLACE, { patch: { x: 5 } }, shop), answer(WIDGET_PLACE, { patch: { pinned: true } }, shop), answer(WIDGET_PLACE, { patch: { width: 300, height: 200 } }, shop)]);
    expect((storage.local.data[WIDGET_PLACES] as Record<string, object>)['shop.example.com']).toEqual({ x: 5, y: 20, pinned: true, width: 300, height: 200 });
  });

  it('not from a frame inside the page, a sender without a tab, nor one whose address is unknown', () => {
    expect(answer(WIDGET_PLACE, { patch: { x: 1 } }, shopFrame)).toBeUndefined();
    expect(answer(WIDGET_PLACE, { patch: { x: 1 } }, nowhere)).toBeUndefined();
    expect(answer(WIDGET_PLACE, { patch: { x: 1 } }, { tab: { id: 7 }, frameId: 0 })).toBeUndefined();
  });

  it.each([
    ['another field', { x: 1, providerUrl: 'https://evil.example.test' }],
    ['a field of another type', { hidden: 'yes' }],
    ['a number that is none', { x: Number.NaN }],
    ['out of any screen', { y: 1e9 }],
    ['a negative size', { width: -5 }],
    ['the chat with a field of its own', { chat: { x: 1, y: 2, width: 3, height: 4, url: 'https://evil.example.test' } }],
    ['the chat without its size', { chat: { x: 1, y: 2 } }],
    ['no object', 'hidden'],
    ['a list', [1, 2]],
  ])('refused whole with %s', async (_, patch) => {
    expect(answer(WIDGET_PLACE, { patch }, shop)).toBeUndefined();
    expect((storage.local.data[WIDGET_PLACES] as Record<string, object>)['shop.example.com']).toEqual({ x: 10, y: 20 });
  });

  it('a place as the widget writes it: kept as it is', () => {
    const place = { x: -12, y: 400, hidden: false, pinned: true, width: 320, height: 240, chat: { x: 10, y: 20, width: 400, height: 500 } };
    expect(placePatch(place)).toEqual(place);
    expect(placePatch({ x: 3, hidden: undefined })).toEqual({ x: 3 }); // as JSON drops it
    expect(placePatch({})).toEqual({});
  });
});

describe('the keys set in Settings → Shortcuts', () => {
  const keys = { 'capture-section': { code: 'KeyS', ctrl: true, alt: true } };
  it("to a page's script in any frame, and to the extension's pages", async () => {
    storage.local.data[PAGE_KEYS_KEY] = keys;
    expect(await answer(PAGE_KEYS, {}, shop)).toEqual({ keys });
    expect(await answer(PAGE_KEYS, {}, shopFrame)).toEqual({ keys });
    expect(await answer(PAGE_KEYS, {}, extensionPage)).toEqual({ keys });
    expect(answer(PAGE_KEYS, {}, nowhere)).toBeUndefined();
  });
  it('kept by another version as something else: none', async () => {
    storage.local.data[PAGE_KEYS_KEY] = 'nonsense';
    expect(await answer(PAGE_KEYS, {}, shop)).toEqual({ keys: {} });
  });

  it('in a web page: asked of the background, and asked again when it says they changed', async () => {
    let stored: object = keys;
    sendMessage.mockImplementation(async (m) => ((m as { type: string }).type === PAGE_KEYS ? { keys: stored } : undefined));
    const added = vi.spyOn(window, 'addEventListener');
    const stop = listenKeysSetHere(askedKeys);
    await settled();
    const heard = added.mock.calls.findLast(([type]) => type === 'keydown')![1] as unknown as (e: object) => void;
    const press = (code: string) => heard({ code, ctrlKey: true, altKey: true, shiftKey: false, metaKey: false, isTrusted: true, repeat: false, isComposing: false, target: document.body, preventDefault() {}, stopImmediatePropagation() {} });
    press('KeyS');
    expect(sendMessage).toHaveBeenLastCalledWith({ type: 'browser-agent:page-key', command: 'capture-section' });
    stored = { 'capture-section': { code: 'KeyD', ctrl: true, alt: true } };
    onMessage.emit({ type: PAGE_VALUES_CHANGED, changed: ['widgetSettings'] }, {}, () => undefined); // not the keys
    await settled();
    expect(sendMessage.mock.calls.filter(([m]) => (m as { type: string }).type === PAGE_KEYS)).toHaveLength(1);
    onMessage.emit({ type: PAGE_VALUES_CHANGED, changed: ['pageKeys'] }, {}, () => undefined);
    await settled();
    sendMessage.mockClear();
    press('KeyS');
    expect(sendMessage).not.toHaveBeenCalled();
    press('KeyD');
    expect(sendMessage).toHaveBeenCalledWith({ type: 'browser-agent:page-key', command: 'capture-section' });
    stop();
    expect(onMessage.listeners.size).toBe(0);
  });
});

describe('served as messages', () => {
  it('each answered on its own type', async () => {
    servePageValues();
    storage.local.data[WIDGET_PLACES] = { 'shop.example.com': { x: 4 } };
    const reply = await new Promise((resolve) => onMessage.emit({ type: WIDGET_PLACE_NOW }, shop, resolve));
    expect(reply).toEqual({ place: { x: 4 } });
    onMessage.listeners.clear();
  });
});

describe('the tabs told of a change', () => {
  beforeEach(() => {
    openTabs = [
      { id: 1, url: 'https://shop.example.com/a' },
      { id: 2, url: 'https://news.example.com/' },
      { id: 3, url: 'chrome://settings/' },
      { id: 4 }, // a tab the extension cannot read
    ];
  });
  beforeAll(() => tellPagesOfChanges());
  const told = () => tabsSend.mock.calls.map(([id, m]) => [id, (m as { changed: string[] }).changed]);

  it("the widget's settings, the actions and the keys: every tab a page's script can be in", async () => {
    await storage.local.set({ [WIDGET_SETTINGS_KEY]: {}, [ACTIONS_KEY]: [], [PAGE_KEYS_KEY]: {} });
    await settled();
    expect(told()).toEqual([[1, ['widgetSettings', 'widgetActions', 'pageKeys']], [2, ['widgetSettings', 'widgetActions', 'pageKeys']]]);
    expect(tabsSend.mock.calls[0]![1]).toEqual({ type: PAGE_VALUES_CHANGED, changed: ['widgetSettings', 'widgetActions', 'pageKeys'] });
  });

  it("a place: only its site's tabs", async () => {
    await storage.local.set({ [WIDGET_PLACES]: { 'shop.example.com': { x: 1 } } });
    await settled();
    expect(told()).toEqual([[1, ['widgetPlace']]]);
  });

  it('a tab with no script there refuses it: no error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    tabsSend.mockRejectedValue(new Error('Could not establish connection. Receiving end does not exist.'));
    await storage.local.set({ [WIDGET_SETTINGS_KEY]: {} });
    await settled();
    expect(tabsSend).toHaveBeenCalledTimes(2);
    expect(error).not.toHaveBeenCalled();
  });

  it('anything else: no tab told', async () => {
    await storage.local.set({ settings: {}, history: [] });
    await storage.session.set({ [WIDGET_SETTINGS_KEY]: {} });
    await settled();
    expect(tabsSend).not.toHaveBeenCalled();
  });
});

describe('placesChangedOn', () => {
  it('the sites whose place changed, came or went', () => {
    expect(placesChangedOn({ oldValue: { a: { x: 1 }, b: { x: 2 }, c: { y: 1, x: 0 } }, newValue: { a: { x: 1 }, b: { x: 3 }, c: { x: 0, y: 1 }, d: {} } })).toEqual(['b', 'd']);
    expect(placesChangedOn({ newValue: { a: {} } })).toEqual(['a']);
    expect(placesChangedOn({ oldValue: 'nonsense', newValue: undefined })).toEqual([]);
  });
});
