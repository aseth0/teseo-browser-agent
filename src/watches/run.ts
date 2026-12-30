// Starting and ending a tab watch (browser.watch, background/watches): saved in watches/store, run in
// its page (content/watch), timed by an alarm, its tab held from being discarded (watches/tab-holds), and
// its end told by a system notification when asked, and to its conversation, unread then (history/read-marks).
import { browser } from 'wxt/browser';
import { limit } from '../core/limits';
import { callPage } from '../page/bridge';
import { tabHolds } from './tab-holds';
import { addEnded, endText, saveNewWatch, saveStart, takeWatch, watchCondition, type Watch, type WatchEnd, type WatchSettings } from './store';
import { originOf } from '../core/util';
import { bestEffort } from '../core/errors';
import { noteHappening } from '../history/read-marks';
import { watchHappening } from '../history/unread';

export const WATCH_ALARM = 'watch:';

// Started again on a page that loaded, it goes on from the last text it logged.
export const startInPage = (w: Watch) => callPage(w.tabId, { op: 'watch-start', id: w.id, ...w.spec, ...(w.log?.length && { last: w.log.at(-1)!.text }) });

// Starts a watch on its tab, with the limits set in Settings (applied by the caller: background/settings
// settingsNow). Throws, saying why, when one more is not allowed or the page cannot be watched (no
// access to the site: AccessRequiredError, as any page call).
export async function addWatch(s: WatchSettings): Promise<Watch> {
  if (!s.spec.gone && !s.spec.appears && !s.spec.changes && s.spec.stableMs === undefined) throw new Error('A watch needs something to watch: gone, appears, changes or stableMs.');
  const tab = await browser.tabs.get(s.tabId);
  const minutes = Math.min(s.minutes ?? limit('watchMinutes'), limit('watchMinutes'));
  const now = Date.now();
  const w: Watch = { ...s, id: crypto.randomUUID(), origin: originOf(tab.url), title: tab.title || tab.url || `tab ${s.tabId}`, createdAt: now, expiresAt: now + minutes * 60_000 };
  // Saved before the page starts watching: a condition met at once fires a watch that is there.
  await saveNewWatch(w, limit('watches'), (running) => new Error(`${running} tab watches are running already, the most allowed (Settings → Limits).`));
  await browser.alarms.create(WATCH_ALARM + w.id, { when: w.expiresAt });
  let first: { text: string; path: string } | null;
  try {
    first = await startInPage(w);
    if (first) await saveStart(w.id, first);
  } catch (e) {
    await takeWatch(w.id);
    await browser.alarms.clear(WATCH_ALARM + w.id);
    throw e;
  }
  await tabHolds.watchStarted(w.tabId);
  return first ? { ...w, log: [{ at: now, text: first.text }], lines: 1, told: 1 } : w;
}

// Ends a watch (once: a second end of the same one does nothing).
export async function endWatch(id: string, end: WatchEnd): Promise<void> {
  const w = await takeWatch(id);
  if (!w) return;
  void browser.alarms.clear(WATCH_ALARM + id);
  if (end.kind !== 'met' && end.kind !== 'closed') void callPage(w.tabId, { op: 'watch-stop', id }).catch(() => undefined);
  void tabHolds.watchEnded(w.tabId);
  if (end.kind === 'cancelled') return;
  const at = Date.now();
  await addEnded({ watch: w, end, at });
  if (w.conversationId) await bestEffort(noteHappening(w.conversationId, watchHappening(endText(end), at)), 'read-marks');
  if (w.notify) notify(w, end);
}

function notify(w: Watch, end: WatchEnd) {
  const site = w.origin.replace(/^https?:\/\//, '');
  browser.notifications
    .create(WATCH_ALARM + w.id, {
      type: 'basic',
      iconUrl: browser.runtime.getURL('/icon/128.png'),
      title: end.kind === 'met' ? `Watch met on ${site}` : `Watch ended on ${site}`,
      message: end.kind === 'met' ? endText(end) : `${watchCondition(w.spec)}: ${endText(end)}`,
      contextMessage: w.title,
    })
    .catch((e: unknown) => console.error('[watch]', e));
}
