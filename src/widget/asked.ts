// What the page widget reads, asked of the background (widget/protocol WIDGET_SETTINGS, WIDGET_PLACE_NOW,
// WIDGET_PLACE): a page's scripts never touch storage, closed to them where the browser can close it
// (background/page-values). Its place is only its own site's, the site the browser says it is on.
import { sendRuntime } from '../core/runtime';
import type { WidgetSettings } from '../storage/settings';
import { WIDGET_PLACE, WIDGET_PLACE_NOW, WIDGET_SETTINGS, type WidgetPlace } from './protocol';

export const askWidgetSettings = async (): Promise<WidgetSettings | undefined> => (await sendRuntime({ type: WIDGET_SETTINGS }))?.settings;
export const askPlace = async (): Promise<WidgetPlace> => (await sendRuntime({ type: WIDGET_PLACE_NOW }))?.place ?? {};
// The place now, read and written inside the places' lock in the background, so that what another tab of
// the site saved meanwhile is kept; not answered (refused, or no background), the change alone.
export const askToSavePlace = async (patch: WidgetPlace): Promise<WidgetPlace> => (await sendRuntime({ type: WIDGET_PLACE, patch })) ?? { ...patch };
