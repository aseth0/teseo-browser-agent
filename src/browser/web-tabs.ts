// The open tabs a site's page may be in: those of the normal windows and of the installed apps' (PWA),
// each window's kind asked for apart (tabs.query takes one). Not a popup's, nor DevTools'.
import { browser, type Browser } from 'wxt/browser';

export async function webTabs(): Promise<Browser.tabs.Tab[]> {
  const [normal, app] = await Promise.all([
    browser.tabs.query({ windowType: 'normal' }),
    browser.tabs.query({ windowType: 'app' }).catch(() => []), // a browser without that kind of window
  ]);
  const seen = new Set(normal.map((t) => t.id));
  return [...normal, ...app.filter((t) => !seen.has(t.id))];
}
