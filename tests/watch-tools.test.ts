// browser.unwatch cancels only a watch the agent started in this conversation: never the user's, nor
// another conversation's (a page could ask the model to).
import { describe, expect, it, vi } from 'vitest';
import type { Watch } from '../src/watches/store';
import { TOOL_SETTINGS } from './helpers';

const watches: Watch[] = [];
const endWatch = vi.fn(async () => undefined);
const addWatch = vi.fn();
const takeNews = vi.fn(async (id: string) => watches.find((w) => w.id === id));
vi.mock('wxt/browser', () => ({ browser: {} }));
vi.mock('../src/watches/run', () => ({ addWatch, endWatch }));
vi.mock('../src/watches/store', async (real) => ({ ...(await real<typeof import('../src/watches/store')>()), loadWatches: async () => watches, loadEndedWatches: async () => [], takeNews }));
const { watchTools } = await import('../src/tools/browser/watch-tools');

const watch = (id: string, change: Partial<Watch>): Watch => ({ id, tabId: 1, spec: { gone: 'x' }, notify: true, wake: 'never', setBy: 'agent', origin: 'https://shop.example.com', title: 't', createdAt: 0, expiresAt: 1, ...change });
const unwatch = watchTools().find((t) => t.name === 'browser.unwatch')!;
const ctx = { settings: TOOL_SETTINGS, signal: new AbortController().signal, conversationId: 'c1' };

describe('browser.unwatch', () => {
  it("cancels the agent's watch of this conversation only", async () => {
    watches.push(watch('mine', { conversationId: 'c1' }), watch('users', { setBy: 'user', conversationId: 'c1' }), watch('other', { conversationId: 'c2' }));
    expect(await unwatch.run({ id: 'users' }, ctx)).toMatchObject({ isError: true });
    expect(await unwatch.run({ id: 'other' }, ctx)).toMatchObject({ isError: true });
    expect(endWatch).not.toHaveBeenCalled();
    expect(await unwatch.run({ id: 'mine' }, ctx)).not.toHaveProperty('isError');
    expect(endWatch).toHaveBeenCalledWith('mine', { kind: 'cancelled' });
  });
});

describe('browser.watch', () => {
  it('takes its arguments with their types: a number that is not one is left out', async () => {
    const watchTool = watchTools().find((t) => t.name === 'browser.watch')!;
    await watchTool.run({ tabId: '3', gone: 'Stop', minutes: 'ten', stableMs: 'soon', notify: 'false' }, ctx).catch(() => undefined);
    expect(addWatch).toHaveBeenCalledWith(expect.objectContaining({ tabId: 3, spec: { gone: 'Stop' }, notify: false }));
    expect(addWatch).toHaveBeenCalledWith(expect.not.objectContaining({ minutes: expect.anything() }));
  });
});

describe('when a watch wakes the chat', () => {
  const tool = watchTools().find((t) => t.name === 'browser.watch')!;
  it('is on the card, to change it before allowing', async () => {
    const edited = await tool.withEdits!({ tabId: 1, changes: '#state', css: true }, { wake: 'change' }, ctx);
    expect(edited).toMatchObject({ changes: '#state', wake: 'change' });
  });
  it('is at the end when not said, and never without a conversation', async () => {
    await tool.run({ tabId: 3, changes: 'State' }, ctx).catch(() => undefined);
    expect(addWatch).toHaveBeenLastCalledWith(expect.objectContaining({ spec: { changes: 'State' }, wake: 'end' }));
    await tool.run({ tabId: 3, changes: 'State', wake: 'change' }, { ...ctx, conversationId: undefined }).catch(() => undefined);
    expect(addWatch).toHaveBeenLastCalledWith(expect.objectContaining({ wake: 'never' }));
  });
});

describe('browser.watch_log', () => {
  const read = watchTools().find((t) => t.name === 'browser.watch_log')!;
  const log = [{ at: 0, text: 'Queued' }, { at: 1000, from: 'Queued', text: 'Shipped' }];
  it("gives what is new, or all of it, of this conversation's watch only", async () => {
    watches.push(watch('log', { conversationId: 'c1', log, lines: 2, told: 1 }), watch('told', { conversationId: 'c1', log, lines: 2, told: 2 }));
    const news = await read.run({ id: 'log' }, ctx);
    expect(news).toMatchObject({ text: expect.stringContaining('"Queued" → "Shipped"') });
    expect(news).toMatchObject({ text: expect.stringContaining('<untrusted_page_content>') });
    expect(await read.run({ id: 'told' }, ctx)).toMatchObject({ text: 'Nothing new in the log of watch told.' });
    expect(await read.run({ id: 'told', all: true }, ctx)).toMatchObject({ text: expect.stringContaining('Shipped') });
    await expect(read.run({ id: 'other' }, ctx)).rejects.toThrow('no tab watch other');
  });
});
