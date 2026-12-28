// The tabs a new agent of the agent manager can work on: not the manager's own, nor one another of
// its agents works on (two would drive the same page); the most recently used first.
import { browser, type Browser } from 'wxt/browser';
import { hostOf } from '../core/util';
import { webTabs } from '../browser/web-tabs';

export interface TabChoice {
  id: number;
  title: string;
  host: string;
}

export function tabChoices(tabs: Browser.tabs.Tab[], managerTabId: number | undefined, taken: number[]): TabChoice[] {
  return tabs
    .filter((t): t is Browser.tabs.Tab & { id: number } => t.id !== undefined && t.id !== managerTabId && !taken.includes(t.id))
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))
    .map((t) => ({ id: t.id, title: t.title || t.url || '', host: hostOf(t.url) }));
}

// Brings the tab to the front of its window, and that window to the front; a tab closed meanwhile, nothing.
export async function goToTab(tabId: number): Promise<void> {
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  if (!tab) return;
  if (tab.windowId !== undefined) await browser.windows.update(tab.windowId, { focused: true });
  await browser.tabs.update(tabId, { active: true });
}

// The tab a session opened here works on: one open on its site (`site`, its conversation's), else the
// web page used last, else any tab, among those no other row works on; with none free, a new tab (in the background), to
// pick another for it in its tab picker.
export async function freeTab(site: string | undefined, taken: number[]): Promise<number> {
  const [open, own] = await Promise.all([webTabs(), browser.tabs.getCurrent()]);
  const choices = tabChoices(open, own?.id, taken);
  const host = hostOf(site);
  const web = new Set(open.filter((t) => /^https?:/.test(t.url ?? '')).map((t) => t.id));
  const pick = (host && choices.find((t) => t.host === host)) || choices.find((t) => web.has(t.id)) || choices[0];
  if (pick) return pick.id;
  const made = await browser.tabs.create({ active: false });
  if (made.id === undefined) throw new Error('No tab to work on');
  return made.id;
}
