// What a web page's scripts read, served by message: storage.local is closed to them where the browser can
// close it (setAccessLevel TRUSTED_CONTEXTS, Chromium), so that a content script in a compromised page can
// neither read the history, memory, skills or settings there nor write them (a provider's URL, MCP servers,
// a planted memory). Firefox has no setAccessLevel: its storage.local stays open to them, though they no
// longer use it; the same messages serve them there.
// - The widget (entrypoints/page-widget): its settings (WIDGET_SETTINGS) and its place on the site of the
//   page the browser says the message comes from, never one the page names (WIDGET_PLACE_NOW), changed the
//   same way (WIDGET_PLACE), its shape checked first.
// - The keys set in Settings → Shortcuts (entrypoints/page-keys): PAGE_KEYS.
// - Each of these, and the widget's actions, changed: the tabs are told (PAGE_VALUES_CHANGED), and ask again.
import { browser, type Browser } from 'wxt/browser';
import { PAGE_KEYS, PAGE_VALUES_CHANGED, type PageValue } from '../core/protocol';
import { onRuntime, sendTab, type MessageOf } from '../core/runtime';
import { isExtensionPage, senderOf } from '../core/sender';
import { isObject, stableJson } from '../core/util';
import { loadPageKeys } from '../shortcuts/store';
import { storageGet } from '../storage/area';
import { PAGE_KEYS_KEY, WIDGET_SETTINGS_KEY } from '../storage/keys';
import type { WidgetSettings } from '../storage/settings';
import { changePlace, loadPlaces } from '../widget/places';
import { ACTIONS_KEY, WIDGET_PLACE, WIDGET_PLACE_NOW, WIDGET_PLACES, WIDGET_SETTINGS, type WidgetPlace } from '../widget/protocol';
import { widgetSite } from '../widget/site';

// Optional: Firefox has none (the types say every browser has it).
type ClosableArea = { setAccessLevel?: (access: { accessLevel: 'TRUSTED_CONTEXTS' }) => Promise<void> };

// storage.local closed to content scripts, on every start of the worker (the browser keeps it so across
// restarts and updates; set again, nothing changes). Where the browser has no such call (Firefox), open
// as it is. Whether it is closed now; a failure is logged, never thrown.
export async function closeStorageToPages(area: ClosableArea = browser.storage.local): Promise<boolean> {
  if (typeof area.setAccessLevel !== 'function') return false;
  try {
    await area.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    return true;
  } catch (e) {
    console.error('[storage]', e);
    return false;
  }
}

// The site of the page a message comes from, as the browser says: its frame's URL (the widget runs in the
// top frame only), else its tab's. Empty for none.
export const senderSite = (sender: Browser.runtime.MessageSender) => widgetSite(sender.url ?? sender.tab?.url);

// A place's change as a page may ask for it: only a place's own fields, each of its type, numbers finite
// and in a range a screen could have. Anything else, nothing (the change refused whole).
const MAX_PX = 100_000;
const coordinate = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_PX;
const size = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_PX;
const flag = (v: unknown) => typeof v === 'boolean';
const box = (v: unknown) => isObject(v) && Object.keys(v).length === 4 && coordinate(v.x) && coordinate(v.y) && size(v.width) && size(v.height);
const PLACE_FIELDS: Record<keyof WidgetPlace, (v: unknown) => boolean> = { x: coordinate, y: coordinate, width: size, height: size, hidden: flag, pinned: flag, chat: box };
export function placePatch(v: unknown): WidgetPlace | undefined {
  if (!isObject(v)) return undefined;
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(v)) {
    if (!Object.hasOwn(PLACE_FIELDS, key)) return undefined;
    if (value === undefined) continue; // as JSON drops it
    if (!PLACE_FIELDS[key as keyof WidgetPlace](value)) return undefined;
    patch[key] = key === 'chat' ? { ...(value as object) } : value;
  }
  return patch;
}

type Sender = Browser.runtime.MessageSender;
// Each message's answer; none (undefined) for a sender it is not for, or a change refused.
export const pageValueHandlers = {
  // Only from a page's top frame, where the widget runs.
  [WIDGET_SETTINGS]: (_msg: MessageOf<typeof WIDGET_SETTINGS>, sender: Sender) => {
    if (!senderOf(sender).fromPage) return;
    return storageGet<WidgetSettings>('local', WIDGET_SETTINGS_KEY).then((settings) => (settings ? { settings } : {}));
  },
  [WIDGET_PLACE_NOW]: (_msg: MessageOf<typeof WIDGET_PLACE_NOW>, sender: Sender) => {
    if (!senderOf(sender).fromPage) return;
    const site = senderSite(sender);
    if (!site) return Promise.resolve({ place: {} });
    return loadPlaces().then((places) => ({ place: isObject(places[site]) ? places[site] : {} }));
  },
  // One change at a time with the others' (widget/places). Only its own page's site: one page neither moves
  // nor hides the widget of another site.
  [WIDGET_PLACE]: (msg: MessageOf<typeof WIDGET_PLACE>, sender: Sender) => {
    if (!senderOf(sender).fromPage) return;
    const site = senderSite(sender);
    const patch = placePatch(msg.patch);
    if (!site || !patch) return;
    return changePlace(site, patch);
  },
  // From a page's script in any frame (a key pressed in a frame reaches only it), or the extension's pages.
  [PAGE_KEYS]: (_msg: MessageOf<typeof PAGE_KEYS>, sender: Sender) => {
    if (sender.tab?.id === undefined && !isExtensionPage(sender)) return;
    return loadPageKeys().then((keys) => ({ keys }));
  },
};

export function servePageValues() {
  onRuntime(WIDGET_SETTINGS, pageValueHandlers[WIDGET_SETTINGS]);
  onRuntime(WIDGET_PLACE_NOW, pageValueHandlers[WIDGET_PLACE_NOW]);
  onRuntime(WIDGET_PLACE, pageValueHandlers[WIDGET_PLACE]);
  onRuntime(PAGE_KEYS, pageValueHandlers[PAGE_KEYS]);
}

// The sites whose place a change of the places touched.
export function placesChangedOn({ oldValue, newValue }: { oldValue?: unknown; newValue?: unknown }): string[] {
  const before = isObject(oldValue) ? oldValue : {};
  const now = isObject(newValue) ? newValue : {};
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((site) => stableJson(before[site]) !== stableJson(now[site]));
}

// Only the tabs a page's script can be in (the extension can read nothing else); a tab without one refuses
// the message, which is no error.
const PAGE_URL = /^(https?|file):/;

// The tabs told when what their scripts ask for changes: the widget's settings, the actions and the keys,
// every tab; a place, only the tabs of its site. One message per tab and change.
export function tellPagesOfChanges() {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const everywhere: PageValue[] = [];
    if (WIDGET_SETTINGS_KEY in changes) everywhere.push('widgetSettings');
    if (ACTIONS_KEY in changes) everywhere.push('widgetActions');
    if (PAGE_KEYS_KEY in changes) everywhere.push('pageKeys');
    const sites = WIDGET_PLACES in changes ? placesChangedOn(changes[WIDGET_PLACES]) : [];
    if (everywhere.length || sites.length) void tellTabs(everywhere, sites).catch((e: unknown) => console.error('[page values]', e));
  });
}

async function tellTabs(everywhere: PageValue[], sites: string[]) {
  const tabs = await browser.tabs.query({});
  await Promise.all(tabs.map(async (tab) => {
    if (tab.id === undefined || !tab.url || !PAGE_URL.test(tab.url)) return;
    const changed: PageValue[] = sites.includes(widgetSite(tab.url)) ? [...everywhere, 'widgetPlace'] : everywhere;
    if (!changed.length) return;
    try {
      await sendTab(tab.id, { type: PAGE_VALUES_CHANGED, changed });
    } catch {
      // no script of the extension there, or none answering: nothing to tell
    }
  }));
}
