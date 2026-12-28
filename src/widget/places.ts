// Where the widget sits on each site, and whether it is hidden there (widget/protocol WIDGET_PLACES):
// changed by the widget itself (through the background: WIDGET_PLACE), and by Settings → Bubble to show it
// again. Only for the extension's own pages and worker: a page's widget never reads storage
// (widget/asked; background/page-values).
import { browser } from 'wxt/browser';
import { storageRecord } from '../storage/area';
import { serialized } from '../storage/serial';
import { WIDGET_PLACES, type WidgetPlace } from './protocol';
import { watchKey } from '../storage/watch';
export { widgetSite } from './site';

export type WidgetPlaces = Record<string, WidgetPlace>;

export const loadPlaces = (): Promise<WidgetPlaces> => storageRecord<WidgetPlace>('local', WIDGET_PLACES);

// The places are one record for every site, written for the widgets of several tabs and by Settings →
// Bubble: each change reads it and writes it whole, one at a time (storage/serial, the extension's Web
// Locks).
const serial = serialized('widgetPlaces');

// In the background, for a widget (only for its own page's site); in Settings → Bubble, for any site. Read
// at the time of writing, inside the lock, so a place another tab saved meanwhile is kept.
export const changePlace = (site: string, patch: WidgetPlace): Promise<WidgetPlace> =>
  serial(async () => {
    const places = await loadPlaces();
    const place = { ...places[site], ...patch };
    await browser.storage.local.set({ [WIDGET_PLACES]: { ...places, [site]: place } });
    return place;
  });

// Settings → Bubble: the floating chat back to its first place and size on every site.
export const forgetChatPlaces = (): Promise<void> =>
  serial(async () => {
    const places = Object.entries(await loadPlaces()).map(([site, { chat: _chat, ...rest }]) => [site, rest]);
    await browser.storage.local.set({ [WIDGET_PLACES]: Object.fromEntries(places) });
  });

export function onPlacesChanged(cb: (places: WidgetPlaces) => void): () => void {
  return watchKey('local', WIDGET_PLACES, (c) => cb((c.newValue as WidgetPlaces | undefined) ?? {}));
}
