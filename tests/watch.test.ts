// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RefStore } from '../src/content/a11y';
import { firstText } from '../src/content/watch-text';
import { startWatch, type WatchFired, type WatchSpec } from '../src/content/watch';

beforeEach(() => {
  document.body.innerHTML = `<main><div id="answer">Hel</div><button id="stop">Stop generating</button></main>`;
});

const watch = (spec: WatchSpec) => {
  let stop = () => {};
  const fired = new Promise<WatchFired>((resolve) => (stop = startWatch(document, new RefStore(), spec, resolve)));
  return { fired, stop: () => stop() };
};
const never = (ms: number) => new Promise<'not yet'>((resolve) => setTimeout(() => resolve('not yet'), ms));

describe('startWatch', () => {
  it('fires once the element is gone', async () => {
    setTimeout(() => document.getElementById('stop')!.remove(), 100);
    const res = await watch({ gone: 'button stop' }).fired;
    expect(res.met).toEqual([{ kind: 'gone', query: 'button stop' }]);
    expect(res.ms).toBeGreaterThanOrEqual(90);
  });

  it('fires once the element appears, by CSS selector', async () => {
    setTimeout(() => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button class="copy">Copy</button>'), 100);
    const res = await watch({ appears: 'button.copy', css: true }).fired;
    expect(res.met).toEqual([{ kind: 'appears', query: 'button.copy' }]);
  });

  it('does not fire while the element is still there', async () => {
    const w = watch({ gone: 'button stop' });
    document.getElementById('answer')!.textContent += 'lo'; // a change, checked
    expect(await Promise.race([w.fired, never(1500)])).toBe('not yet');
    w.stop();
  });

  it('reads the element it found again, not the whole page, and nothing while the page is still', async () => {
    document.body.innerHTML = '<main><div id="answer">Hel</div>' + '<button>Other</button>'.repeat(100) + '<button>Stop generating</button></main>';
    const refs = new RefStore();
    const refFor = vi.spyOn(refs, 'refFor'); // a search names every button on the page
    let stop = () => {};
    const fired = new Promise<WatchFired>((resolve) => (stop = startWatch(document, refs, { gone: 'button stop', stableMs: 100 }, resolve)));
    const answer = document.getElementById('answer')!;
    const growing = setInterval(() => (answer.textContent += 'l'), 200);
    setTimeout(() => clearInterval(growing), 1000);
    expect(await Promise.race([fired, never(3500)])).toBe('not yet');
    stop();
    expect(refFor.mock.calls.length).toBeLessThan(150); // one search (101), then the button alone
  }, 10_000);

  it('fires once an element found by its name appears', async () => {
    setTimeout(() => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button>Copy</button>'), 100);
    const res = await watch({ appears: 'button copy' }).fired;
    expect(res.met).toEqual([{ kind: 'appears', query: 'button copy' }]);
  });

  it('does not fire for gone when the page has more than a search reads', async () => {
    document.body.innerHTML = '<p>line</p>'.repeat(5000) + '<button>Stop generating</button>';
    const w = watch({ gone: 'button stop' });
    expect(await Promise.race([w.fired, never(300)])).toBe('not yet');
    w.stop();
  }, 30_000); // 5,000 nodes read in jsdom take seconds on a loaded machine

  it('waits for the page to stop changing too', async () => {
    const answer = document.getElementById('answer')!;
    const growing = setInterval(() => (answer.textContent += 'l'), 50);
    setTimeout(() => {
      clearInterval(growing);
      document.getElementById('stop')!.remove();
    }, 300);
    const res = await watch({ gone: '#stop', css: true, stableMs: 500 }).fired;
    expect(res.met).toEqual([{ kind: 'gone', query: '#stop' }, { kind: 'stable', ms: 500 }]);
    expect(res.ms).toBeGreaterThanOrEqual(750);
  });

  it('stops for good when stopped', async () => {
    const w = watch({ gone: '#stop', css: true });
    w.stop();
    document.getElementById('stop')!.remove();
    expect(await Promise.race([w.fired, never(1300)])).toBe('not yet');
  });
});

describe('a watch that logs a text', () => {
  const logging = (spec: WatchSpec) => {
    const texts: (string | null)[] = [];
    const onFire = vi.fn();
    const first = firstText(document, { ...spec, changes: spec.changes! });
    const stop = startWatch(document, new RefStore(), { ...spec, path: first.path, last: first.text }, onFire, (t) => texts.push(t));
    return { texts, onFire, first, stop };
  };
  beforeEach(() => {
    document.body.innerHTML = '<main><p>Order</p><div><span>State</span><b role="status">Queued</b></div><p id="other">x</p></main>';
  });

  it('tells each new text of the element, found by words that it then no longer has, and does not end', async () => {
    const w = logging({ changes: 'status queued' });
    expect(w.first.text).toBe('Queued');
    document.querySelector('b')!.textContent = 'Preparing';
    await vi.waitFor(() => expect(w.texts).toEqual(['Preparing']), 3000);
    document.getElementById('other')!.textContent = 'y'; // another change of the page is not logged
    await never(1300);
    expect(w.texts).toEqual(['Preparing']);
    expect(w.onFire).not.toHaveBeenCalled();
    w.stop();
  });

  it('goes on with the element that replaced it, by its place', async () => {
    const w = logging({ changes: 'Queued' });
    document.querySelector('b')!.outerHTML = '<b>Shipped</b>';
    await vi.waitFor(() => expect(w.texts).toEqual(['Shipped']), 3000);
    w.stop();
  });

  it('says it is gone only once it has been for a while', async () => {
    const w = logging({ changes: 'b', css: true });
    document.querySelector('b')!.remove();
    await never(1500);
    expect(w.texts).toEqual([]);
    await vi.waitFor(() => expect(w.texts).toEqual([null]), 8000);
    w.stop();
  }, 12_000);

  it('logs the last text before it ends, and refuses an element that is not there', async () => {
    const order: string[] = [];
    const first = firstText(document, { changes: 'b', css: true });
    startWatch(document, new RefStore(), { changes: 'b', css: true, appears: '#done', last: first.text }, () => order.push('end'), (t) => order.push(String(t)));
    document.querySelector('b')!.textContent = 'Shipped';
    document.querySelector('main')!.insertAdjacentHTML('beforeend', '<i id="done">ok</i>');
    await vi.waitFor(() => expect(order).toEqual(['Shipped', 'end']), 3000);
    expect(() => firstText(document, { changes: 'nothing like this' })).toThrow('No element matches changes');
  });

  it("never reads a secret field's value", () => {
    document.body.innerHTML = '<input id="p" type="password" value="hunter2">';
    expect(firstText(document, { changes: '#p', css: true }).text).not.toContain('hunter2');
  });
});
