// A run's conversation as its chat would keep it, from the events the background sends (as
// sidepanel/agent-state does): for a run with no chat (a scheduled task's), which the background saves itself.
import { appendContext, keepSystemMemory } from '../core/messages';
import type { BackgroundToPanel } from '../core/protocol';
import type { Message } from '../core/types';

export function historyAfter(history: Message[], evt: BackgroundToPanel): Message[] {
  switch (evt.type) {
    case 'context':
      return appendContext(history, evt.items);
    case 'system-memory':
      return keepSystemMemory(history, evt.memory);
    case 'message':
      return [...history, evt.message];
    case 'tool-match':
    case 'auto-attach': {
      const last = history.at(-1);
      if (last?.role !== 'user') return history;
      return [...history.slice(0, -1), evt.type === 'tool-match' ? { ...last, toolMatch: evt.match } : { ...last, autoAttach: evt.check }];
    }
    default:
      return history;
  }
}

// The questions a run asks the user (they wait while no chat shows them).
export const isQuestion = (m: BackgroundToPanel): m is Extract<BackgroundToPanel, { id: string }> =>
  (m.type === 'confirm' || m.type === 'access' || m.type === 'user-request' || m.type === 'more-steps') && typeof m.id === 'string';
