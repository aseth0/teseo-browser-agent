// A conversation this page shows, as the background asks for it (CHAT_SHOWING: background/user-notices): whether
// it is on screen in the window that has the focus (what the model notifies is then not shown apart), and where
// its chat is, to bring it to the front (`where`; none: it is only shown here, its chat is another's). As it comes
// on screen, what was notified of it is seen (NOTICE_SEEN).
import { useEffect, useRef } from 'react';
import { browser } from 'wxt/browser';
import { CHAT_SHOWING, NOTICE_SEEN, type ChatPlace } from '../core/protocol';
import { askRuntime, onRuntime } from '../core/runtime';
import { useStableCallback } from './useStableCallback';

export function useShowsConversation(id: string | undefined, onScreen: boolean, where?: () => Promise<ChatPlace | undefined>): void {
  const windowId = useRef<number | undefined>(undefined);
  const placeNow = useStableCallback(async () => (await where?.()) ?? {});
  const hasPlace = !!where;
  useEffect(() => {
    if (!id) return;
    // Known before it is asked, to answer at once (only the page that shows it may answer); again as it shows:
    // its tab may have gone to another window. Unknown where this page cannot ask.
    void Promise.resolve()
      .then(() => browser.windows.getCurrent())
      .then((w) => void (windowId.current = w.id), () => undefined);
    return onRuntime(CHAT_SHOWING, ({ conversationId, inWindow }) => {
      if (conversationId !== id) return undefined;
      if (inWindow === undefined) return hasPlace ? placeNow() : undefined;
      return onScreen && (windowId.current === undefined || windowId.current === inWindow) ? {} : undefined;
    });
  }, [id, onScreen, hasPlace, placeNow]);
  useEffect(() => {
    if (id && onScreen) void askRuntime({ type: NOTICE_SEEN, conversationId: id }, 'user-notices');
  }, [id, onScreen]);
}
