// A screenshot the model takes, of a page whose sensitive fields are painted over meanwhile
// (content/mask): passwords, card and one-time-code fields, fields named like secrets, the user's own
// selectors for the site (Settings → Chromium DevTools) and frames from other sites. No mask, no
// capture: masking needs the same access to the site as reading the page, and a capture whose mask
// did not hold to its end (the page navigated, or drew a new field) is not given.
import { browser } from 'wxt/browser';
import type { RunSettings } from '../../core/types';
import { hostOf } from '../../core/util';
import { maskSelectorsFor } from '../../devtools/mask-rules';
import { callPage } from '../../page/bridge';

export const CHANGED = 'The page changed during the capture: try again.';

// What `capture` gives, taken with the tab's page masked, and how many fields were. `remask`: for a
// capture that changes the layout first (a phone's view), which may show fields the mask did not see.
export async function masked<T>(tabId: number, host: string, settings: Pick<RunSettings, 'devtoolsMask'>, capture: (remask: () => Promise<void>) => Promise<T>): Promise<{ shot: T; count: number }> {
  const selectors = maskSelectorsFor(settings.devtoolsMask, host);
  const { token, count } = await callPage(tabId, { op: 'mask', selectors });
  let shot: T;
  let stillMasked = false;
  try {
    shot = await capture(async () => void (await callPage(tabId, { op: 'remask', token, selectors })));
  } finally {
    // False too when the page is gone: what was captured may not have been masked.
    stillMasked = await callPage(tabId, { op: 'unmask', token }).catch(() => false);
  }
  if (!stillMasked || hostOf((await browser.tabs.get(tabId)).url) !== host) throw new Error(CHANGED);
  return { shot, count };
}
