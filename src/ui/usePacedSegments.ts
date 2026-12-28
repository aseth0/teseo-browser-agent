// What streams, as it is shown: each render of an answer parses all of its Markdown again, so past
// PACE_FROM characters the next render waits twice as long as the last one took (at least a frame, at most
// PACE_MOST_MS): a long answer shows in fewer, larger steps, and the panel stays free between them. Shorter
// text, and the end of the stream (nothing left streaming), show at once.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LiveSegment } from '../core/live';

export const PACE_FROM = 4_000; // characters streamed
const PACE_LEAST_MS = 16;
export const PACE_MOST_MS = 500;

const sizeOf = (segments: LiveSegment[]) => segments.reduce((n, s) => n + s.text.length, 0);

export function usePacedSegments(segments: LiveSegment[]): LiveSegment[] {
  const at = !segments.length || sizeOf(segments) < PACE_FROM;
  const [shown, setShown] = useState(segments);
  // Shown at once: kept as shown (in this render, not another commit), for the paced ones to go on from.
  if (at && shown !== segments) setShown(segments);
  const timing = useRef({ last: -Infinity, cost: 0, started: 0 });
  // How long the render of what was shown took, to its commit.
  useLayoutEffect(() => {
    const t = timing.current;
    if (t.started) t.cost = performance.now() - t.started;
    t.started = 0;
  }, [shown]);
  useEffect(() => {
    if (at || segments === shown) return;
    const t = timing.current;
    const show = () => {
      t.last = t.started = performance.now();
      setShown(segments);
    };
    const wait = t.last + Math.min(PACE_MOST_MS, Math.max(PACE_LEAST_MS, 2 * t.cost)) - performance.now();
    if (wait <= 0) return show();
    const timer = setTimeout(show, wait);
    return () => clearTimeout(timer);
  }, [at, segments, shown]);
  return at ? segments : shown;
}
