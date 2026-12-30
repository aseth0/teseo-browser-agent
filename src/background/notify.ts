import { browser } from 'wxt/browser';

export interface Notification {
  title: string;
  message: string;
  contextMessage?: string; // smaller, where the system shows it
}

const basic = (n: Notification) => ({ type: 'basic' as const, iconUrl: browser.runtime.getURL('/icon/128.png'), ...n });

// A notification from the extension, for what a shortcut could not do (it has no popup to say it in).
export function notify(title: string, message: string) {
  void browser.notifications.create(basic({ title, message })).catch((e: unknown) => console.error('[notify]', e));
}

// One with an id, for its click. Not shown (the system or the browser does not let it): only logged, never thrown.
export async function notifyAs(id: string, n: Notification): Promise<void> {
  try {
    await browser.notifications.create(id, basic(n));
  } catch (e) {
    console.error('[notify]', e);
  }
}
// The one with that id says this now, where it still shows. Firefox has no update: shown again in its place.
export async function updateNotification(id: string, n: Notification): Promise<void> {
  try {
    if (browser.notifications.update) await browser.notifications.update(id, basic(n));
    else if (id in (await browser.notifications.getAll())) await browser.notifications.create(id, basic(n));
  } catch (e) {
    console.error('[notify]', e);
  }
}
export async function clearNotification(id: string): Promise<void> {
  try {
    await browser.notifications.clear(id);
  } catch {
    // none shown
  }
}
