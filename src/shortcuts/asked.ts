// The keys set in Settings → Shortcuts, for a web page's script (entrypoints/page-keys): asked of the
// background (core/protocol PAGE_KEYS), and asked again when it says they changed (core/page-values). A
// page's scripts never touch storage (background/page-values).
import { onPageValuesChanged } from '../core/page-values';
import { PAGE_KEYS } from '../core/protocol';
import { sendRuntime } from '../core/runtime';
import { asPageKeys, type KeysSource } from './keys';

const load = async () => asPageKeys((await sendRuntime({ type: PAGE_KEYS }))?.keys);
export const askedKeys: KeysSource = {
  load,
  watch: (cb) => onPageValuesChanged(['pageKeys'], () => void load().then(cb, () => undefined)),
};
