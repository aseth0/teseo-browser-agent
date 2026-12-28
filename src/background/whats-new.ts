// The What's new page opened once under a new release (core/whats-new decides): checked at the worker's
// start, from runtime.onInstalled, and when a window opens (a page waiting for the browser's first
// window). Listening from the worker's start, as onInstalled's listener must.
// The page opens as a tab of its own behind the one in front, in the last focused window, which is not
// brought forward: what the user is doing stays in front. A browser with no window yet (started in
// the background) keeps it pending for its first window instead of opening one.
import { browser } from 'wxt/browser';
import { installedVersion } from '../core/links';
import { openedState, WHATS_NEW_KEY, whatsNewOn, whatsNewStep, type InstallEvent, type WhatsNewState } from '../core/whats-new';
import { storageGet } from '../storage/area';
import { SETTINGS_KEY, type Settings } from '../storage/settings-types';

const report = (e: unknown) => console.error("[what's new]", e);
const load = () => storageGet<WhatsNewState>('local', WHATS_NEW_KEY);
// The one setting it needs, read as stored (no secrets, nothing normalized).
const setting = () => storageGet<Partial<Settings>>('local', SETTINGS_KEY);
const save = (state: WhatsNewState) => browser.storage.local.set({ [WHATS_NEW_KEY]: state });

// The page, as open-manager openWhatsNew opens it by hand.
const WHATS_NEW_PAGE = '/whats-new.html';

// One step at a time: the worker's start and onInstalled come together, and each reads what the other kept.
let queue: Promise<void> = Promise.resolve();
const enqueue = (event?: InstallEvent) => void (queue = queue.then(() => step(event)).catch(report));

async function step(event?: InstallEvent): Promise<void> {
  const [state, settings] = await Promise.all([load(), setting()]);
  const next = whatsNewStep({ state, installed: installedVersion(), on: whatsNewOn(settings), ...(event && { event }) });
  if (next.save) await save(next.save);
  if (next.open) await show(next.save ?? state ?? {});
}

async function show(state: WhatsNewState): Promise<void> {
  const windows = await browser.windows.getAll({ windowTypes: ['normal'] });
  const target = windows.find((w) => w.focused) ?? windows[0];
  if (target?.id === undefined) return; // pending until a window opens
  // Kept as opened before the tab opens: a worker stopped between the two never opens it twice.
  await save(openedState(state));
  const url = browser.runtime.getURL(WHATS_NEW_PAGE);
  if ((await browser.tabs.query({ url: `${url}*` }).catch(() => [])).length) return; // already open
  await browser.tabs.create({ url, windowId: target.id, active: false });
}

export function listenWhatsNew(): void {
  browser.runtime.onInstalled.addListener(({ reason, previousVersion }) => enqueue({ reason, ...(previousVersion && { previousVersion }) }));
  browser.windows.onCreated.addListener((w) => {
    if (w.type === 'normal') enqueue();
  });
  enqueue();
}
