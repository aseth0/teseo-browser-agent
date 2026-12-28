// The chat for a tab whose window has no side panel (an installed app's, a popup), for what was to go
// to the side panel (`to`): as capture/plan chatPlace says, the chat floated on the tab's page, or else,
// where the page does not float it (no widget, or no frame runs there), the chat full screen in a tab.
// Asked once what opens the chat inside the gesture (background/open-chat, capture/run) has opened the
// side panel, which there shows nothing: a tab's panel opened with the pin off is not noted. For what is
// handed over after the gesture's first moment (a capture, a stopped recording, a tab's audio): nothing
// here needs the gesture. A tab gone, or a window with a side panel: as it was.
import { browser } from 'wxt/browser';
import { openFullChat } from '../browser/open-manager';
import { windowHasNoPanel } from '../browser/window-panel';
import { chatPlace } from '../capture/plan';
import { floatingChatAvailable } from '../core/build';
import { bestEffort } from '../core/errors';
import { handoffTo, type HandoffTo } from '../core/handoff';
import { forgetTabPanel } from '../core/side-panel';
import { floatOnTab } from './float';

export async function chatWithoutPanel(tab: { id: number; windowId?: number }, to: HandoffTo): Promise<HandoffTo> {
  if (to.tab !== undefined || to.full || !floatingChatAvailable()) return to;
  try {
    const windowId = tab.windowId ?? (await browser.tabs.get(tab.id)).windowId;
    if (!(await windowHasNoPanel(windowId))) return to;
  } catch {
    return to;
  }
  forgetTabPanel(tab.id);
  const place = chatPlace({ onPage: false, noPanel: true, floats: await floatOnTab(tab.id) });
  if (place === 'floating') return handoffTo({ tab: tab.id });
  await bestEffort(openFullChat(), 'chat');
  return handoffTo({ full: true });
}
