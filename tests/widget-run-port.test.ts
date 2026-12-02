// An action's run over its port (widget/client), in a page whose extension is reloaded or updated
// meanwhile: the script left there is cut off, and every call on a port it opened, closed or not, throws
// "Extension context invalidated". None may leave the run as an error no one caught (the signal's
// listeners and the port's run outside any try of the caller), which would show on the extension's card.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeStorage } from './fakes/browser';
import { pageBrowser } from './fakes/panel';

const fake = pageBrowser(fakeStorage());
vi.mock('wxt/browser', () => ({ browser: fake.browser }));

const { askRuntime } = await import('../src/core/runtime');
const { runAction } = await import('../src/widget/client');
const { STOPPED, WIDGET_ACTIONS, WIDGET_RUN } = await import('../src/widget/protocol');

const uncaught: unknown[] = [];
const onThrown = (e: unknown) => void uncaught.push(e);
const settle = () => new Promise((r) => setTimeout(r, 10));
const handlers = { onDelta: () => undefined };
const reply = { outputs: [] };
let revive: (() => void) | undefined;
beforeEach(() => {
  fake.ports.length = 0;
  uncaught.length = 0;
  process.on('uncaughtException', onThrown);
  process.on('unhandledRejection', onThrown);
});
afterEach(() => {
  revive?.();
  revive = undefined;
  process.off('uncaughtException', onThrown);
  process.off('unhandledRejection', onThrown);
});

describe("an action's run in a script cut off from the extension", () => {
  it('over before: its signal aborted later (the widget leaving the page) does not touch its port again', async () => {
    const stop = new AbortController();
    const run = runAction({ id: 'a1', input: '' }, handlers, stop.signal);
    fake.port(WIDGET_RUN)!.send({ type: 'reply', reply });
    expect(await run).toEqual(reply);
    revive = fake.cutOff();
    stop.abort();
    await settle();
    expect(uncaught).toEqual([]);
  });

  it('closed by the background before: the same', async () => {
    const stop = new AbortController();
    const run = runAction({ id: 'a1', input: '' }, handlers, stop.signal);
    fake.port(WIDGET_RUN)!.lose();
    expect(await run).toBeUndefined();
    revive = fake.cutOff();
    stop.abort();
    await settle();
    expect(uncaught).toEqual([]);
  });

  it('still going: stopped, it settles without an error', async () => {
    const stop = new AbortController();
    const run = runAction({ id: 'a1', input: '' }, handlers, stop.signal);
    revive = fake.cutOff();
    stop.abort();
    expect(await run).toEqual({ error: STOPPED });
    await settle();
    expect(uncaught).toEqual([]);
  });

  it('waiting for the user to confirm: their answer, which cannot be sent, ends it with no answer', async () => {
    const run = runAction({ id: 'a1', input: '' }, { ...handlers, onConfirm: async () => 'allow' as const });
    const port = fake.port(WIDGET_RUN)!;
    revive = fake.cutOff();
    port.send({ type: 'confirm', id: 'c1', summary: 'Add to the cart' });
    expect(await run).toBeUndefined();
    await settle();
    expect(uncaught).toEqual([]);
  });

  it('asked for there: no answer, not an error', async () => {
    revive = fake.cutOff();
    expect(await runAction({ id: 'a1', input: '' }, handlers)).toBeUndefined();
  });
});

describe('a best-effort message from a script cut off from the extension', () => {
  it('is settled with no answer, never thrown at its caller', async () => {
    revive = fake.cutOff();
    let asked: Promise<unknown> | undefined;
    expect(() => (asked = askRuntime({ type: WIDGET_ACTIONS }, 'test'))).not.toThrow();
    expect(await asked).toBeUndefined();
    await settle();
    expect(uncaught).toEqual([]);
  });
});
