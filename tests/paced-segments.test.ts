// @vitest-environment jsdom
// ui/usePacedSegments: a short answer shows each token at once; a long one at a pace set by how long its
// renders take; the end of the stream at once.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveSegment } from '../src/core/live';
import { PACE_FROM, PACE_MOST_MS, usePacedSegments } from '../src/ui/usePacedSegments';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let shown: LiveSegment[] = [];
let slowMs = 0; // how long rendering a new text takes, in fake time
function Shows({ segments }: { segments: LiveSegment[] }) {
  const now = usePacedSegments(segments);
  if (now !== shown && slowMs) vi.advanceTimersByTime(slowMs);
  shown = now;
  return null;
}
const text = (n: number): LiveSegment[] => [{ kind: 'text', text: 'x'.repeat(n) }];
const sizeShown = () => shown.reduce((n, s) => n + s.text.length, 0);

let root: ReturnType<typeof createRoot>;
const show = (segments: LiveSegment[]) => act(() => root.render(createElement(Shows, { segments })));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  root = createRoot(document.createElement('div'));
  slowMs = 0;
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('usePacedSegments', () => {
  it('shows a short answer token by token, each at once', () => {
    for (let n = 1; n <= 50; n++) {
      show(text(n));
      expect(sizeShown()).toBe(n);
    }
  });

  it('shows a long one at a pace, the latest text each time', () => {
    show(text(PACE_FROM - 1));
    show(text(PACE_FROM)); // the first paced one: at once
    expect(sizeShown()).toBe(PACE_FROM);
    show(text(PACE_FROM + 10)); // right after: waits
    show(text(PACE_FROM + 20));
    expect(sizeShown()).toBe(PACE_FROM);
    act(() => vi.advanceTimersByTime(PACE_MOST_MS));
    expect(sizeShown()).toBe(PACE_FROM + 20);
  });

  it('waits twice as long as the last render took', () => {
    slowMs = 100;
    show(text(PACE_FROM));
    show(text(PACE_FROM + 1)); // shown at once, in 100 ms
    expect(sizeShown()).toBe(PACE_FROM + 1);
    show(text(PACE_FROM + 2));
    act(() => vi.advanceTimersByTime(99)); // 199 ms since the last was shown
    expect(sizeShown()).toBe(PACE_FROM + 1);
    act(() => vi.advanceTimersByTime(1));
    expect(sizeShown()).toBe(PACE_FROM + 2);
  });

  it('shows the end of the stream at once', () => {
    show(text(PACE_FROM));
    show(text(PACE_FROM + 10));
    show([]);
    expect(shown).toEqual([]);
  });
});
