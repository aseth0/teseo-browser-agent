// Where the conversations open in another chat now are, for a list that says it and leads there: the Agents Panel
// (history/held says so), or what the chat that shows each answers (CHAT_SHOWING: ui/useShowsConversation), with
// its tab's title. Asked again every moment while shown: a chat moves, a tab changes its title.
import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { CHAT_SHOWING, type ChatPlace } from '../core/protocol';
import { askRuntime } from '../core/runtime';
import { withTimeout } from '../core/util';
import type { Holder } from '../history/held';

const AGAIN_MS = 3000;
const ANSWER_MS = 1000; // a page frozen in the background does not answer

export type WhereOpen =
  | { in: 'manager' }
  | { in: 'tab'; title?: string } // floating on it, or in its own side panel
  | { in: 'window'; here: boolean; title?: string } // a window's side panel: this one's, or beside the tab that window shows
  | { in: 'full' } // full screen, in a tab of its own
  | { in: 'unknown' }; // its chat has not answered

export async function whereOpen(conversationId: string, holder: Holder): Promise<WhereOpen> {
  if (holder === 'manager') return { in: 'manager' };
  const place = await withTimeout<ChatPlace | undefined>(askRuntime({ type: CHAT_SHOWING, conversationId }, 'where-open'), ANSWER_MS, () => undefined);
  if (place?.tabId !== undefined) {
    if (!place.sidePanel) return { in: 'full' };
    const tab = await browser.tabs.get(place.tabId).catch(() => undefined);
    return { in: 'tab', ...(tab?.title && { title: tab.title }) };
  }
  if (place?.windowId !== undefined) {
    const own = await browser.windows.getCurrent().catch(() => undefined);
    if (own?.id === place.windowId) return { in: 'window', here: true };
    const [tab] = await browser.tabs.query({ active: true, windowId: place.windowId }).catch(() => []);
    return { in: 'window', here: false, ...(tab?.title && { title: tab.title }) };
  }
  return { in: 'unknown' };
}

export function whereText(w: WhereOpen): string {
  switch (w.in) {
    case 'manager': return 'In the Agents Panel';
    case 'tab': return w.title ? `In the chat of the tab “${w.title}”` : 'In the chat of a tab';
    case 'window': return w.here ? "In this window's side panel" : `In another window's side panel${w.title ? `, at “${w.title}”` : ''}`;
    case 'full': return 'In the chat full screen, in a tab of its own';
    case 'unknown': return 'In another chat';
  }
}

// By conversation; one not known yet is not in it.
export function useWhereOpen(held: ReadonlyMap<string, Holder>): ReadonlyMap<string, WhereOpen> {
  const [where, setWhere] = useState<ReadonlyMap<string, WhereOpen>>(new Map());
  const asked = JSON.stringify([...held]);
  useEffect(() => {
    const ids = JSON.parse(asked) as [string, Holder][];
    if (!ids.length) return;
    let current = true; // an older read must not replace that of the ones listed now
    const read = async () => {
      const found = await Promise.all(ids.map(async ([id, holder]) => [id, await whereOpen(id, holder)] as const));
      if (current) setWhere((was) => (JSON.stringify([...was]) === JSON.stringify(found) ? was : new Map(found)));
    };
    void read();
    const t = setInterval(() => void read(), AGAIN_MS);
    return () => {
      current = false;
      clearInterval(t);
    };
  }, [asked]);
  return where;
}
