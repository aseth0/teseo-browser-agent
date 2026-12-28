// The bubble and the floating chat off a page while it is captured: the user's capture (capture/run)
// and the model's (browser.screenshot, devtools.screenshot). Not kept for the site.
import { sendTab } from '../core/runtime';
import { sleep } from '../core/util';
import { WIDGET_HIDE } from './protocol';

// The widget answers once the page is painted so. A tab that is not shown paints nothing and would
// never answer: no longer waited for than this (what is captured there is drawn for the capture).
export const WIDGET_HIDE_WAIT_MS = 500;

// No widget on the page, or a page that takes no message: nothing to hide.
export async function hideWidget(tabId: number, hidden: boolean): Promise<void> {
  try {
    await Promise.race([sendTab(tabId, { type: WIDGET_HIDE, hidden }), sleep(WIDGET_HIDE_WAIT_MS)]);
  } catch {
    // nothing to hide
  }
}

// `run` with the widget off the page; shown again whatever comes of it.
export async function withWidgetHidden<T>(tabId: number, run: () => Promise<T>): Promise<T> {
  await hideWidget(tabId, true);
  try {
    return await run();
  } finally {
    await hideWidget(tabId, false);
  }
}
