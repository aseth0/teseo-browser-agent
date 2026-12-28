// What a page's scripts (the widget, the keys set in Settings → Shortcuts) read is asked of the background,
// never read from storage (background/page-values): told that one changed (PAGE_VALUES_CHANGED), they ask
// for it again. Returns the listener's removal, which a script cut off from the extension may call too.
import { PAGE_VALUES_CHANGED, type PageValue } from './protocol';
import { onRuntime } from './runtime';

export function onPageValuesChanged(wanted: readonly PageValue[], cb: (changed: PageValue[]) => void): () => void {
  return onRuntime(PAGE_VALUES_CHANGED, (msg) => {
    const changed = Array.isArray(msg.changed) ? msg.changed.filter((v) => wanted.includes(v)) : [];
    if (changed.length) cb(changed);
  });
}
