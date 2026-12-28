// What a request carries of its conversation, built one way for the run (background/run-setup's
// LoopContext.view) and for the views that show the requests (ui/calls): with the session store on
// (Settings → Auto-inject → Session store), its items sent X times as their references first
// (session-store/view; X 1 when the request would not fit), and its parts attached on their own left out after as many
// (session-store/attach-view);
// what came earlier in the turn shortened (Settings → Compaction → During a turn: its results left to
// the store then), more when it would not
// fit the model's window (`squeeze`, in the run only), then compacted (modelView), with what a
// summary leaves reachable after it (session-store/turns).
import type { AutoInjectKind } from './auto-inject';
import type { Message } from '../core/types';
import type { Settings } from '../storage/settings-types';
import { sessionStoreOf, sessionStoreOn } from '../session-store/settings';
import { sessionView } from '../session-store/view';
import { withoutExpiredParts } from '../session-store/attach-view';
import { sessionToolResult } from '../session-store/items';
import { withSummaryIndex } from '../session-store/turns';
import { modelView } from './compaction';
import { inRunOf, squeezeRun, type Repeatable } from './in-run';

interface RequestSeen {
  elements?: ReadonlyMap<string, string>; // the page elements each action's result carried (the run only)
  squeeze?: 0 | 1 | 2;
  repeatable?: Repeatable;
  skip?: readonly AutoInjectKind[]; // left out of this conversation (the chat's ✨ menu)
}

// A view of one request (ui/calls/calls CallOptions.view): the system prompt and the conversation it carries.
export type RequestViewOf = (system: string | undefined, history: Message[]) => { system?: string; messages: Message[] };

export function requestView(settings: Settings, system: string | undefined, messages: Message[], seen: RequestSeen = {}) {
  const store = sessionStoreOn(settings, seen.skip) ? sessionStoreOf(settings.sessionStore) : undefined;
  const wholeFor = seen.squeeze ? 1 : sessionStoreOf(settings.sessionStore).wholeFor;
  // Its parts attached on their own are left out as their items are, also once it is off (session-store/attach-view).
  const stored = withoutExpiredParts(store ? sessionView(messages, { wholeFor, minChars: store.minChars }) : messages, wholeFor);
  const out = modelView(system, squeezeRun(stored, inRunOf(settings.compaction?.inRun), { ...seen, ...(store && { shortens: sessionToolResult }) }));
  // After a summary, what stays reachable behind it (session-store/turns).
  return store ? { ...out, messages: withSummaryIndex(out.messages, messages, store.minChars) } : out;
}
