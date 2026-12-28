import { afterEach, describe, expect, it } from 'vitest';
import { Watchdog } from '../src/providers/watchdog';

// A request already given up (the user's Stop, before the request is made): what was asked of it still
// fails, as a fetch with an aborted signal does. Nobody waits on it any more, so its failure must not be
// left unhandled: the browser lists each one as an error of the extension.
describe('Watchdog.guard once the request is given up', () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => void unhandled.push(reason);
  afterEach(() => {
    process.off('unhandledRejection', onUnhandled);
    unhandled.length = 0;
  });
  const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

  it('fails with the reason and leaves no failure unhandled', async () => {
    process.on('unhandledRejection', onUnhandled);
    const stop = new AbortController();
    stop.abort();
    const wd = new Watchdog(stop.signal);
    const asked = Promise.reject(stop.signal.reason); // what fetch returns with an aborted signal
    await expect(wd.guard(asked)).rejects.toBe(stop.signal.reason);
    await settled();
    expect(unhandled).toEqual([]);
  });

  it('a read asked for after the request was disposed of leaves none either', async () => {
    process.on('unhandledRejection', onUnhandled);
    const wd = new Watchdog(new AbortController().signal);
    wd.dispose();
    await expect(wd.guard(Promise.reject(new Error('the body is gone')))).rejects.toBeDefined();
    await settled();
    expect(unhandled).toEqual([]);
  });
});
