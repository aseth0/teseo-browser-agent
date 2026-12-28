// The divider between the agent manager's list and its chat, dragged; where it was left is kept in
// this page's localStorage (a convenience for this browser only, which may refuse it). Dragged well
// under the list's least width, the list folds: its width stays as it was before that drag.
import { useCallback, useState, type PointerEvent } from 'react';

const KEY = 'manager:split';
const LIST_MIN = 260; // its head: the title and its buttons, and the sessions' titles
const CHAT_MIN = 320;
const DEFAULT_WIDTH = 320;
export const FOLD_UNDER = LIST_MIN / 2; // dragged narrower than this, the list folds

// The list's width, leaving both sides wide enough.
export const clampSplit = (px: number, total: number) => Math.round(Math.max(LIST_MIN, Math.min(px, total - CHAT_MIN)));

function stored(): number {
  try {
    const n = Number(localStorage.getItem(KEY));
    return n > 0 ? n : DEFAULT_WIDTH;
  } catch {
    return DEFAULT_WIDTH;
  }
}

export function useSplit(onFold?: () => void): { width: number; onPointerDown: (e: PointerEvent<HTMLElement>) => void } {
  const [width, setWidth] = useState(stored);
  const onPointerDown = useCallback((e: PointerEvent<HTMLElement>) => {
    const handle = e.currentTarget;
    const left = handle.parentElement?.getBoundingClientRect().left ?? 0;
    const total = handle.parentElement?.clientWidth ?? window.innerWidth;
    handle.setPointerCapture(e.pointerId);
    let last = width;
    function end() {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('lostpointercapture', end);
      try {
        localStorage.setItem(KEY, String(last));
      } catch {
        // kept for this visit only
      }
    }
    const move = (m: globalThis.PointerEvent) => {
      const px = m.clientX - left;
      if (!onFold || px >= FOLD_UNDER) return setWidth((last = clampSplit(px, total)));
      setWidth((last = width)); // as wide as before the drag, for when it is shown again
      end();
      onFold();
    };
    // Ends when the capture goes: on pointerup, and on pointercancel too (as every drag here does).
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', end);
  }, [width, onFold]);
  return { width, onPointerDown };
}

// The list of sessions shown, or folded to a narrow rail, as it was left (this browser's localStorage).
const LIST_KEY = 'manager:list';
export function useListShown(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(() => {
    try {
      return localStorage.getItem(LIST_KEY) !== 'folded';
    } catch {
      return true;
    }
  });
  const set = useCallback((on: boolean) => {
    setShown(on);
    try {
      localStorage.setItem(LIST_KEY, on ? 'shown' : 'folded');
    } catch {
      // kept for this visit only
    }
  }, []);
  return [shown, set];
}
