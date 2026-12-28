// The keys set in Settings → Shortcuts as stored (storage.local): read back only as keys (another version
// may have written them), and kept whole on each change. The extension's own pages and worker read them
// here; a web page's script asks the background for them (shortcuts/asked).
import { browser } from 'wxt/browser';
import { PAGE_KEYS_KEY } from '../storage/keys';
import { watchKey } from '../storage/watch';
import { asPageKeys as asKeys, type KeysSource, type PageKeys } from './keys';

export const loadPageKeys = async (): Promise<PageKeys> => asKeys((await browser.storage.local.get(PAGE_KEYS_KEY))[PAGE_KEYS_KEY]);
export const savePageKeys = (keys: PageKeys): Promise<void> => browser.storage.local.set({ [PAGE_KEYS_KEY]: keys });
// Returns the unsubscribe.
export const onPageKeysChanged = (cb: (keys: PageKeys) => void): (() => void) => watchKey('local', PAGE_KEYS_KEY, (change) => cb(asKeys(change.newValue)));
// For shortcuts/listen in the extension's own pages.
export const storedKeys: KeysSource = { load: loadPageKeys, watch: onPageKeysChanged };
