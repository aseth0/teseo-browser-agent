// Settings → Auto-inject → Session store → Attach what matches (session-store/attach): on with the store
// unless switched off, the match needed and how many parts per request.
import { attachMax } from '../storage/settings-select';
import type { AttachDefaults, SessionStoreSettings } from '../storage/settings-types';

// The match needed by default is lower than memory's (60): a part has many more words than an item.
export const SESSION_ATTACH_DEFAULTS: AttachDefaults = { threshold: 50, max: 3, most: 8 };
export const sessionAttachOf = (s: SessionStoreSettings | undefined) => {
  const auto = s?.autoAttach ?? {};
  return { enabled: auto.enabled !== false, threshold: auto.threshold ?? SESSION_ATTACH_DEFAULTS.threshold, max: attachMax(auto, SESSION_ATTACH_DEFAULTS) };
};
