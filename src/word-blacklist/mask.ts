// What a text sent out to be embedded is masked with: the terms' masking (word-blacklist/store
// loadBlacklist), or the text as it is while the blacklist is off or has no terms.
import { loadBlacklist } from './store';

export const loadMask = async (): Promise<(s: string) => string> => (await loadBlacklist())?.blacklist.mask ?? ((s: string) => s);
