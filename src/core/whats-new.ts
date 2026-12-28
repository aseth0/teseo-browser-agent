// The "What's new" page (entrypoints/whats-new), opened once the first time the extension runs under a
// release number higher than any it ran under before, unless Settings → About turns it off (Settings
// whatsNew). The logic is here; background/whats-new wires it to the browser.
//
// What tells a new release: the highest release number the extension has run under, kept in storage.local
// (WHATS_NEW_KEY) and compared with the manifest's `version` each time the worker starts. Not
// runtime.onInstalled alone: Chromium fires it with reason "update" on every ↻ of an unpacked extension,
// the same version included, and Firefox on every reload of a temporary add-on; Firefox fires none on a
// downgrade; and a downgrade then back up (another branch's build of an older number, then this one)
// would show the same page twice. Only the manifest's `version` counts: `version_name`, which names a
// development build's branch and commit, never does, so a reload or a branch swap of the same release
// opens nothing. onInstalled helps only once, when nothing is kept yet (the first build with this page):
// an update from an older release (its previousVersion) opens it, an install just keeps the version.
import { compareVersions, parseVersion } from './update-check';

// storage.local: { seen, pending }. A key of its own, which earlier builds never read.
export const WHATS_NEW_KEY = 'whatsNewSeen';

export interface WhatsNewState {
  seen?: string; // the highest release number the extension ran under
  pending?: string; // the version whose page is to open, when the browser has no window yet
}

// What runtime.onInstalled said, when the step runs from it.
export interface InstallEvent {
  reason: string; // "install", "update", …
  previousVersion?: string;
}

export interface WhatsNewStep {
  save?: WhatsNewState; // what to keep, when it changes
  open?: string; // the version whose page to open now
}

// Settings whatsNew: on unless turned off.
export const whatsNewOn = (settings: { whatsNew?: boolean } | undefined | null): boolean => settings?.whatsNew !== false;

// One decision, at the worker's start (no `event`), from runtime.onInstalled (`event`) or when a window
// opens. `installed`: the manifest's version; `on`: the setting.
// - Newer than the highest seen: keep it, and open its page (pending until it has opened) if on.
// - The same, or older (a downgrade): keep the highest, open nothing; a page still pending for this
//   version opens (unless turned off meanwhile: then it is dropped).
// - Nothing kept yet: an update from an older release (onInstalled's previousVersion) counts as above;
//   an install, or an update with no previous version, keeps the version and opens nothing; the worker's
//   start alone waits for onInstalled, which follows it.
export function whatsNewStep({ state, installed, on, event }: { state: WhatsNewState | undefined; installed: string | undefined; on: boolean; event?: InstallEvent }): WhatsNewStep {
  const now = parseVersion(installed);
  if (!now) return {};
  const seen = parseVersion(state?.seen);
  const base = seen ?? (event?.reason === 'update' ? parseVersion(event.previousVersion) : undefined);
  if (!base) return event ? { save: { seen: now } } : {};
  if (compareVersions(now, base) > 0) return on ? { save: { seen: now, pending: now }, open: now } : { save: { seen: now } };
  const pending = on && parseVersion(state?.pending) === now ? now : undefined;
  const next: WhatsNewState = { seen: base, ...(pending && { pending }) };
  const same = state?.seen === next.seen && state?.pending === next.pending;
  return { ...(!same && { save: next }), ...(pending && { open: pending }) };
}

// The state once its pending page has opened (or was given up).
export const openedState = (state: WhatsNewState): WhatsNewState => (state.seen ? { seen: state.seen } : {});
