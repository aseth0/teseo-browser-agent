// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// Whether a chat of the Agents Panel is on screen: the page keeps the chats of the rows not shown loaded, their
// iframe `hidden`, and their own document is visible all the same.
vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
vi.mock('../src/ui/floating-frame', () => ({ FLOATING: false, MANAGER: true }));
const frame = document.createElement('iframe');
Object.defineProperty(window, 'frameElement', { configurable: true, value: frame });
const { chatOnScreen, chatViewNow, watchOnScreen } = await import('../src/entrypoints/sidepanel/chat-view');
afterEach(() => (frame.hidden = false));

describe('a chat of the Agents Panel', () => {
  it('is on screen only while its row is the one shown, and says when that changes', async () => {
    const changed = vi.fn();
    const off = watchOnScreen(changed);
    expect(chatOnScreen()).toBe(true);
    frame.hidden = true;
    expect(chatOnScreen()).toBe(false);
    expect(chatViewNow().shown).toBe(true); // the panel's tab shows: its alerts go by that
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    off();
    changed.mockClear();
    frame.hidden = false;
    await new Promise((r) => setTimeout(r, 0));
    expect(changed).not.toHaveBeenCalled();
  });
});
