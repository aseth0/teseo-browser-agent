// What the worker knows at once of a tab's chat on its page: a capture's shortcut must open the side
// panel (or not) before it awaits anything (capture/run). The storage key the floating chat keeps
// (FLOATING_PREFIX) outlives the page: it brings the chat back after a reload, also when the tab has
// moved on to a page without the widget. So a tab counts once its widget says so (widget-host), and no
// longer once a page starts loading there, until that page's widget says so again. A worker that has
// just started knows none: the side panel opens (and widget/no-panel sees to a window without one).
// Each fact (TabFact):
// - 'floating': the chat floats on its page now;
// - 'noPanel': the tab is in a window without a side panel (an installed app's, a popup) and its page
//   shows the widget, so the chat for it floats there, whether it is open yet or not (the widget opens
//   it when told to); until it moves to another window too;
// - 'framesBlocked': its page lets no frame run (its server sandboxed the document): no chat floats
//   there, so in a window without a side panel what opens it goes full screen in a tab (widget/no-panel).
//   Said by the widget once its chat's frame ran nothing; the widget asking for its actions again on
//   that page (an SPA's move) changes nothing.
import { browser } from 'wxt/browser';

export type TabFact = 'floating' | 'noPanel' | 'framesBlocked';
const facts: Record<TabFact, Set<number>> = { floating: new Set(), noPanel: new Set(), framesBlocked: new Set() };

export function noteTab(tabId: number, fact: TabFact, on: boolean) {
  if (on) facts[fact].add(tabId);
  else facts[fact].delete(tabId);
}

// Whether the chat for that tab is the one on its page: floating there now, or the only one it can have.
export const chatOnPage = (tabId: number) => facts.floating.has(tabId) || (facts.noPanel.has(tabId) && !facts.framesBlocked.has(tabId));

const forget = (tabId: number) => {
  for (const tabs of Object.values(facts)) tabs.delete(tabId);
};

export function listenFloatingTabs() {
  browser.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status === 'loading') forget(tabId);
  });
  browser.tabs.onRemoved.addListener(forget);
  // Moved to another window (an installed app's tab opened in the browser's): whether that one has a side
  // panel is asked again where it matters (widget/no-panel), and the widget's next ask marks it again.
  browser.tabs.onAttached.addListener((tabId) => void facts.noPanel.delete(tabId));
}
