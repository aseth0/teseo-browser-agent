// The fold of a long conversation (fold.ts), as the chat keeps it: which turn it draws from, what opens
// more of it, and how a jump to a folded message (a chapter, a compaction's divider, your message brought
// back to the message box) opens the fold to it first.
import { createContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Message } from '../../core/types';
import { foldedOf, moreFrom, shownFrom, turnKey, turnOf, type Folded } from './fold';
import { turnsOf } from './turns';

export interface Fold {
  from: number; // the first turn drawn
  turns: number; // all of them
  folded?: Folded; // what is behind the mark; none: every turn is drawn
  hidden: number; // the messages of the history in the turns not drawn (its first ones)
  // The agents started in the background from a turn not drawn that still work, and the session of the
  // only one (given by the chat that knows them).
  working?: { count: number; open?: () => void };
  opened: boolean; // more is drawn than the setting says: it can be folded again
  more: () => void; // one step more
  toChapter: () => void; // up to where the chapter the first turn drawn is in starts
  all: () => void;
  again: () => void; // back to the last turns
  isFolded: (m: Message) => boolean;
  // Draws from the turn `m` is in when it is folded, then runs `then` (with it drawn: to scroll to it).
  reveal: (m: Message, then?: () => void) => void;
}

// None where the chat draws every turn (a preview, a conversation only shown).
export const FoldContext = createContext<Fold | undefined>(undefined);

// `last`: the turns drawn (0: all). `scroller`: the list of messages, which stays where you were reading
// as turns are drawn above it or taken away.
export function useFold(history: Message[], conversationId: string, last: number, scroller: RefObject<HTMLElement | null>): Fold {
  const turns = useMemo(() => turnsOf(history), [history]);
  // Kept with its conversation: another one opens folded.
  const [openedIn, setOpenedIn] = useState<{ id: string; turn: string }>();
  const opened = openedIn?.id === conversationId ? openedIn.turn : undefined;
  const from = shownFrom(turns, last, opened);
  const base = shownFrom(turns, last);
  const fromBottom = useRef<number>(undefined);
  const after = useRef<() => void>(undefined);
  useLayoutEffect(() => {
    const list = scroller.current;
    if (list && fromBottom.current !== undefined) list.scrollTop = list.scrollHeight - fromBottom.current;
    fromBottom.current = undefined;
  }, [from, scroller]);
  useEffect(() => {
    const then = after.current;
    after.current = undefined;
    then?.();
  }, [from]);
  return useMemo(() => {
    const open = (turn: string | undefined, keep = true) => {
      const list = scroller.current;
      fromBottom.current = keep && list ? list.scrollHeight - list.scrollTop : undefined;
      setOpenedIn(turn === undefined ? undefined : { id: conversationId, turn });
    };
    const openAt = (at: number, keep = true) => open(at <= 0 ? 'all' : turnKey(turns[at]!), keep);
    const folded = foldedOf(turns, from);
    return {
      from,
      turns: turns.length,
      folded,
      hidden: turns.slice(0, from).reduce((n, t) => n + (t.user ? 1 : 0) + t.messages.length, 0),
      opened: from < base,
      more: () => openAt(moreFrom(from)),
      toChapter: () => folded?.chapter && openAt(folded.chapter.at),
      all: () => open('all'),
      again: () => open(undefined),
      isFolded: (m) => {
        const at = turnOf(turns, m);
        return at >= 0 && at < from;
      },
      reveal: (m, then) => {
        const at = turnOf(turns, m);
        if (at < 0 || at >= from) return then?.();
        after.current = then;
        openAt(at, false);
      },
    };
  }, [turns, from, base, conversationId, scroller]);
}
