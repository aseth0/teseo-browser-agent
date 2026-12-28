import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolContext } from '../src/core/types';

// The bubble and the chat floating on a page are off it while the page is captured, the model's
// captures included, and shown again whatever comes of the capture.
const calls: string[] = [];
let answer: (hidden: boolean) => Promise<unknown> = async () => undefined;
let shot: () => Promise<string> = async () => 'data:image/jpeg;base64,SHOT';
const tabs = {
  get: async (id: number) => ({ id, active: true, windowId: 1, url: 'https://shop.example.test/' }),
  sendMessage: vi.fn(async (_t: number, m: { hidden: boolean }) => {
    calls.push(`hide:${m.hidden}`);
    return answer(m.hidden);
  }),
  captureVisibleTab: vi.fn(async () => {
    calls.push('capture');
    return shot();
  }),
};
vi.mock('wxt/browser', () => ({ browser: { tabs } }));
// The page's side of the mask (content/mask): how many fields it painted over, and whether it held.
let fields = 0;
let held = true;
let maskable = true;
vi.mock('../src/page/bridge', () => ({
  callPage: vi.fn(async (_t: number, req: { op: string }) => {
    calls.push(req.op);
    if (req.op === 'mask') {
      if (!maskable) throw new Error('no access to this page');
      return { token: 'k', count: fields };
    }
    return req.op === 'unmask' ? held : undefined;
  }),
}));
vi.mock('../src/core/image', () => ({ shrinkImage: async (_b: Blob, _side: number, o: { keep: unknown }) => o.keep, blobOf: () => new Blob() }));

const { hideWidget, withWidgetHidden, WIDGET_HIDE_WAIT_MS } = await import('../src/widget/hide');
const { readTools } = await import('../src/tools/browser/read-tools');

beforeEach(() => {
  calls.length = 0;
  answer = async () => undefined;
  shot = async () => 'data:image/jpeg;base64,SHOT';
  fields = 0;
  held = true;
  maskable = true;
});
afterEach(() => vi.useRealTimers());

describe('withWidgetHidden', () => {
  it('hides the widget, runs, and shows it again', async () => {
    expect(await withWidgetHidden(7, async () => (calls.push('run'), 'done'))).toBe('done');
    expect(calls).toEqual(['hide:true', 'run', 'hide:false']);
  });

  it('shows the widget again when what runs fails', async () => {
    await expect(withWidgetHidden(7, async () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(calls).toEqual(['hide:true', 'hide:false']);
  });

  it('goes on where the page has no widget', async () => {
    answer = async () => Promise.reject(new Error('Could not establish connection.'));
    expect(await withWidgetHidden(7, async () => 'done')).toBe('done');
  });

  it('does not wait for a page that is not painted', async () => {
    vi.useFakeTimers();
    answer = () => new Promise(() => undefined); // a tab that is not shown never paints
    let done = false;
    void hideWidget(7, true).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(WIDGET_HIDE_WAIT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
});

describe('browser.screenshot', () => {
  const tool = readTools().find((t) => t.name === 'browser.screenshot')!;
  const ctx = { tabId: 7, settings: {} } as ToolContext;

  it('captures the page with its sensitive fields masked and the widget off it', async () => {
    expect(await tool.run({}, ctx)).toEqual({ type: 'image', mediaType: 'image/jpeg', data: 'SHOT' });
    expect(calls).toEqual(['mask', 'hide:true', 'capture', 'hide:false', 'unmask']);
  });

  it('says how many fields it masked', async () => {
    fields = 2;
    expect(await tool.run({}, ctx)).toMatchObject({ type: 'image', note: '2 sensitive fields were masked' });
  });

  it('shows the widget again and takes the mask away when the capture fails', async () => {
    shot = async () => Promise.reject(new Error('no'));
    await expect(tool.run({}, ctx)).rejects.toThrow();
    expect(calls).toEqual(['mask', 'hide:true', 'capture', 'hide:false', 'unmask']);
  });

  it('no mask, no capture: a page it cannot mask is not captured', async () => {
    maskable = false;
    await expect(tool.run({}, ctx)).rejects.toThrow(/no access to this page/);
    expect(calls).toEqual(['mask']);
  });

  it('gives no capture whose mask did not hold to its end', async () => {
    held = false;
    await expect(tool.run({}, ctx)).rejects.toThrow(/changed during the capture/);
  });
});
