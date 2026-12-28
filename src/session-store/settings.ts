// Settings → Auto-inject → Session store: a long text the conversation was given goes whole for a few
// requests, then as a reference the session tools read it back by (session-store/view). Off by default.
import { autoInjectOn, type AutoInjectKind } from '../context/auto-inject';
import type { Settings, SessionStoreSettings } from '../storage/settings-types';
import { SESSION_READ } from './names';
import { within } from '../core/util';

export const SESSION_DEFAULTS = { enabled: false, wholeFor: 2, minChars: 400 } as const;
export const SESSION_RANGES = { wholeFor: [1, 15], minChars: [100, 20000] } as const;
export type SessionStore = { enabled: boolean; wholeFor: number; minChars: number };

export const sessionStoreOf = (s: SessionStoreSettings | undefined): SessionStore => ({
  enabled: !!s?.enabled,
  wholeFor: within(s?.wholeFor, SESSION_RANGES.wholeFor, SESSION_DEFAULTS.wholeFor),
  minChars: within(s?.minChars, SESSION_RANGES.minChars, SESSION_DEFAULTS.minChars),
});

// Whether it is on for this conversation: in Settings, not left out from the chat's ✨ menu, and with
// session.read to read a reference back (switched off in Settings → Tools, nothing goes as a reference).
export const sessionStoreOn = (settings: Settings, skip: readonly AutoInjectKind[] = []) =>
  autoInjectOn(settings, 'sessionStore', skip) && !settings.disabledTools?.includes(SESSION_READ);
