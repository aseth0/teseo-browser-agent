import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WATCH_CHANGED } from '../src/page/protocol';
import type { Watch } from '../src/watches/store';
import { fakeBrowser, fakeEvent, fakeStorage } from './fakes/browser';

// A change a tab watch logs leaves its conversation unread when it is to wake the chat, and only then.
const storage = fakeStorage();
const onMessage = fakeEvent<(m: unknown, sender: unknown, reply: () => void) => unknown>();
vi.mock('wxt/browser', () => ({
  browser: fakeBrowser(storage, { runtime: { onMessage }, tabs: { onUpdated: fakeEvent(), onRemoved: fakeEvent() }, alarms: { onAlarm: fakeEvent() }, notifications: { onClicked: fakeEvent() } }),
}));
vi.mock('../src/background/open-chat', () => ({ showChat: vi.fn() }));
const { listenWatches } = await import('../src/background/watches');
const { loadReadMarks } = await import('../src/history/read-marks');
const { loadWatches, WATCHES_KEY } = await import('../src/watches/store');

listenWatches();
beforeEach(() => storage.reset());
const changes = async (wake: Watch['wake'], tabId = 7) => {
  storage.local.data.convIndex = [{ id: 'c1' }];
  storage.session.data[WATCHES_KEY] = [{ id: 'w', tabId: 7, conversationId: 'c1', wake, spec: { changes: '.stock' } }];
  onMessage.emit({ type: WATCH_CHANGED, id: 'w', text: 'In stock' }, { tab: { id: tabId }, frameId: 0 }, () => undefined);
  await new Promise((r) => setTimeout(r, 20));
  return { said: (await loadReadMarks()).c1?.last?.text, lines: (await loadWatches())[0]!.lines };
};

describe('a change a tab watch sees', () => {
  it('leaves its conversation unread when it wakes the chat', async () => {
    expect(await changes('change')).toEqual({ said: 'The watch saw a change: In stock', lines: 1 });
  });
  it('is only logged when it does not, and ignored from another tab', async () => {
    expect(await changes('end')).toEqual({ said: undefined, lines: 1 });
    expect(await changes('change', 8)).toEqual({ said: undefined, lines: undefined });
  });
});
