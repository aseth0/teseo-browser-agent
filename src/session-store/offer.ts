// Which of the tools that read on after a cut an agent is offered, beside its own: the one rule the
// run (background/run-setup), the chat's tools menu and request views (useAgentTools, ui/request-parts)
// and Settings → Tools follow.
// - The session tools while the session store is on for the conversation (sessionStoreOn: in Settings,
//   not left out from the chat's ✨ menu, session.read not switched off), but those Settings → Tools
//   switches off; tools.read_more otherwise.
// - Neither for an agent offered no other tool.
import type { AutoInjectKind } from '../context/auto-inject';
import { autoInjectGlobal, autoInjectOn } from '../context/auto-inject';
import type { Settings } from '../storage/settings-types';
import { READ_MORE_TOOL, SESSION_READ, SESSION_TOOLS } from './names';
import { sessionStoreOn } from './settings';

export interface ReadOnOffer {
  session: string[]; // the session tools offered
  readMore: boolean; // tools.read_more offered
  store: boolean; // the session store is on for the run (the system prompt says so)
}

// `own`: the names of the tools an agent is offered otherwise (the session tools among them do not count).
export function readOnOffer(own: Iterable<string>, settings: Settings, skip: readonly AutoInjectKind[] = []): ReadOnOffer {
  const withTools = [...own].some((n) => !SESSION_TOOLS.includes(n) && n !== READ_MORE_TOOL);
  const store = withTools && sessionStoreOn(settings, skip);
  const session = store ? SESSION_TOOLS.filter((n) => !settings.disabledTools?.includes(n)) : [];
  return { session, readMore: withTools && !store, store };
}

// `tools` as offered with that rule: the session tools found among them only as it says, and
// `readMore` (tools.read_more, as the caller has it) added when it says so.
export function withReadOn<T extends { name: string }>(tools: readonly T[], settings: Settings, skip: readonly AutoInjectKind[] | undefined, readMore: T): { tools: T[]; store: boolean } {
  const offer = readOnOffer(tools.map((t) => t.name), settings, skip);
  const kept = tools.filter((t) => t.name !== READ_MORE_TOOL && (!SESSION_TOOLS.includes(t.name) || offer.session.includes(t.name)));
  return { tools: offer.readMore ? [...kept, readMore] : kept, store: offer.store };
}

// Whether a menu that switches tools on and off lists a session tool (`name`) in this conversation:
// while the session store is on for it; with session.read switched off, only session.read, to switch it
// on again (without it no other is offered).
export function sessionToolListed(name: string, settings: Settings, skip: readonly AutoInjectKind[] = []): boolean {
  if (!SESSION_TOOLS.includes(name)) return true;
  if (!autoInjectOn(settings, 'sessionStore', skip)) return false;
  return name === SESSION_READ || !settings.disabledTools?.includes(SESSION_READ);
}

// Why Settings → Tools' session tool `name` is not offered whatever the conversation, if it is not.
export function sessionToolNeeds(name: string, settings: Settings): 'Session store' | typeof SESSION_READ | undefined {
  if (!SESSION_TOOLS.includes(name)) return undefined;
  if (!autoInjectGlobal(settings, 'sessionStore')) return 'Session store';
  return name !== SESSION_READ && settings.disabledTools?.includes(SESSION_READ) ? SESSION_READ : undefined;
}
