// Whether a window has no side panel: an installed app's (PWA) or a popup, which the browser gives none
// (sidePanel.open there settles and shows nothing). A window that cannot be asked about counts as
// having one.
import { browser } from 'wxt/browser';

// By the window's type, as windows.get gives it: only a normal window has one (none given: as normal).
export const typeHasNoPanel = (type: string | undefined) => type !== undefined && type !== 'normal';

export async function windowHasNoPanel(windowId: number): Promise<boolean> {
  try {
    return typeHasNoPanel((await browser.windows.get(windowId)).type);
  } catch {
    return false;
  }
}
