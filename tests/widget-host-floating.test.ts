import { describe, expect, it, vi } from 'vitest';
import { fakeEvent } from './fakes/browser';
import type { Message } from '../src/core/types';

// The page widget tells the background whether the chat floats on its page: the background keeps it
// at hand (background/floating-tabs) for a capture's shortcut.
const open = vi.fn(async (_o: unknown) => undefined);
const onMessage = fakeEvent<(msg: unknown, sender: unknown, reply: (r: unknown) => void) => unknown>();
const event = () => fakeEvent();
const stored: Record<string, unknown> = { 'floating:7': {} };
const written: Record<string, unknown>[] = []; // storage.session's writes
vi.mock('wxt/browser', () => ({
  browser: {
    runtime: { onMessage, onInstalled: event(), getURL: (p: string) => `chrome-extension://ext${p}` },
    permissions: { onAdded: event(), onRemoved: event() },
    storage: {
      onChanged: event(),
      session: { get: async (key: string) => (key in stored ? { [key]: stored[key] } : {}), set: async (items: Record<string, unknown>) => void written.push(items), remove: async () => undefined },
    },
    commands: { onCommand: event() },
    tabs: { onRemoved: event() },
    sidePanel: { open },
  },
}));
let saved: object[] = []; // the actions saved (Settings → Actions)
vi.mock('../src/widget/store', () => ({ syncWidgetScript: async () => undefined, actionStore: { load: async () => saved }, bubbleEverywhere: () => false }));
vi.mock('../src/page/granted', () => ({ grantedOneByOne: async () => [] }));
vi.mock('../src/agents/profiles', () => ({ agentStore: { load: async () => [], onChanged: () => undefined } }));
vi.mock('../src/background/settings', () => ({ settingsNow: async () => ({}) }));
vi.mock('../src/background/panel-mode', () => ({ panelFollowsNow: () => true }));
let shown = false; // the window's side panel shows, where opening it would close it (background/panel-windows)
vi.mock('../src/background/panel-windows', () => ({ panelShownIn: (windowId: number) => shown && windowId === 2 }));
const noteTab = vi.fn();
vi.mock('../src/background/floating-tabs', () => ({ noteTab }));
const { hostWidget } = await import('../src/background/widget-host');
const { WIDGET_ACTIONS, WIDGET_FLOATING, WIDGET_OPEN_CHAT } = await import('../src/widget/protocol');

const stopFloating = vi.fn();
const awayToPanel = vi.fn((_tab: number): { conversationId: string; history: Message[] } | undefined => undefined);
hostWidget({ stopFloating, awayToPanel });
const fromPage = { tab: { id: 7, url: 'https://shop.example.com/' }, frameId: 0, url: 'https://shop.example.com/' };
const ask = (msg: unknown) => new Promise((resolve) => onMessage.emit(msg, fromPage, resolve));

describe('the widget says the chat floats on its page', () => {
  it('when it asks for its actions with the chat floating there', async () => {
    expect(await ask({ type: WIDGET_ACTIONS })).toMatchObject({ floating: true });
    expect(noteTab).toHaveBeenCalledWith(7, 'floating', true);
  });
  it('when the chat opens or closes there', async () => {
    noteTab.mockClear();
    await ask({ type: WIDGET_FLOATING, open: true });
    expect(noteTab).toHaveBeenLastCalledWith(7, 'floating', true);
    await ask({ type: WIDGET_FLOATING, open: false });
    expect(noteTab).toHaveBeenLastCalledWith(7, 'floating', false);
    expect(stopFloating).toHaveBeenCalledWith(7); // closed: its run stops
  });
  it("when its page lets no frame run: the chat cannot float there, nor be the one a capture goes to", async () => {
    noteTab.mockClear();
    stopFloating.mockClear();
    await ask({ type: WIDGET_FLOATING, open: false, blocked: true });
    expect(noteTab.mock.calls).toEqual([[7, 'floating', false], [7, 'framesBlocked', true]]);
    // Not closed by the user: its run goes on, away (the agent brought the tab here), for the side panel.
    expect(stopFloating).not.toHaveBeenCalled();
  });
});

describe('the actions beside a selection', () => {
  it('marked only on those of the page that show there: on a click, taking a text or the selection', async () => {
    const { newAction } = await import('../src/widget/actions');
    const act = (id: string, more: object) => ({ ...newAction(), id, name: id, tool: 't', where: ['https://shop.example.com/*'], ...more });
    saved = [act('sel', { input: 'selection', besideSelection: true }), act('text', { besideSelection: true }), act('none', { input: 'none', besideSelection: true }),
      act('plain', {}), act('elsewhere', { where: ['https://other.example.com/*'], besideSelection: true }), act('off', { enabled: false, besideSelection: true })];
    const { actions } = (await ask({ type: WIDGET_ACTIONS })) as { actions: { id: string; besideSelection?: boolean }[] };
    saved = [];
    expect(actions.map((a) => [a.id, !!a.besideSelection])).toEqual([['sel', true], ['text', true], ['none', false], ['plain', false]]);
  });
});

describe("the bubble's open chat", () => {
  const bubble = { tab: { id: 7, windowId: 2, url: 'https://shop.example.com/' }, frameId: 0, url: 'https://shop.example.com/' };
  const openChat = () => new Promise((resolve) => onMessage.emit({ type: WIDGET_OPEN_CHAT }, bubble, resolve));
  it("opens the window's side panel inside the click", async () => {
    expect(await openChat()).toEqual({ opened: true });
    expect(open).toHaveBeenCalledWith({ windowId: 2 });
  });
  it('leaves it open where it shows already and opening it would close it (Vivaldi)', async () => {
    open.mockClear();
    shown = true;
    expect(await openChat()).toEqual({ opened: true });
    expect(open).not.toHaveBeenCalled();
    shown = false;
  });
  it('hands the run of the chat that floated there, away, to the side panel', async () => {
    awayToPanel.mockReturnValueOnce({ conversationId: 'c1', history: [{ role: 'user', parts: [{ type: 'text', text: 'open the photo' }] }] });
    written.length = 0;
    expect(await openChat()).toEqual({ opened: true });
    expect(awayToPanel).toHaveBeenCalledWith(7);
    await vi.waitFor(() => expect(written.length).toBe(1));
    expect(written[0]?.widgetChat).toMatchObject({ payload: { kind: 'conversation', conversationId: 'c1', messages: [{ role: 'user', parts: [{ type: 'text', text: 'open the photo' }] }] } });
  });
  it('asks for none when the chat floats there', async () => {
    awayToPanel.mockClear();
    await new Promise((resolve) => onMessage.emit({ type: WIDGET_OPEN_CHAT, floating: true }, bubble, resolve));
    expect(awayToPanel).not.toHaveBeenCalled();
  });
});
