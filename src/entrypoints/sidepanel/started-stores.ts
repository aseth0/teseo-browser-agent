// What each agent started in the background of this chat is doing, as the background tells it
// (background/started-agents): a conversation state of its own per agent, the same as the chat's
// (agent-state), so that its session shows with the chat's own pieces: its messages, what streams, its
// turn going or ended. Kept by row while the page lives; one not told of since the page loaded has none
// (its saved conversation is read instead: StartedSession).
import { useSyncExternalStore } from 'react';
import type { BackgroundToPanel } from '../../core/protocol';
import { initialAgentState, type AgentState } from './agent-state';
import { createAgentStore, type LiveSource } from './agent-store';

type Store = ReturnType<typeof createAgentStore>;
const stores = new Map<string, Store>();
const listeners = new Set<() => void>();

type Told = Extract<BackgroundToPanel, { type: 'agent-session' | 'agent-event' | 'agent-end' }>;
export const isStartedEvent = (event: BackgroundToPanel): event is Told => event.type === 'agent-session' || event.type === 'agent-event' || event.type === 'agent-end';

export function startedEvent(event: Told): void {
  let store = stores.get(event.row);
  if (event.type === 'agent-session') {
    if (!store) {
      stores.set(event.row, (store = createAgentStore(initialAgentState(event.conversation))));
      for (const l of [...listeners]) l();
    }
    store.dispatch({ type: 'load', conversationId: event.conversation, history: event.history });
    if (event.working) store.dispatch({ type: 'run', history: event.history });
    return;
  }
  if (!store) return; // nothing known of it: its session is read from the history
  if (event.type === 'agent-event') store.dispatch({ type: 'event', event: event.event });
  else store.dispatch(event.stopped ? { type: 'stop' } : { type: 'finish' });
}

// Those of the agents the chat no longer lists are dropped.
export function keepStarted(rows: readonly string[]): void {
  for (const row of [...stores.keys()]) if (!rows.includes(row)) stores.delete(row);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const NONE: { state?: AgentState; live?: LiveSource } = {};
const never = () => () => undefined;

// The state of that agent's session and what streams in it; none while the background told nothing of it.
export function useStartedSession(row: string | undefined): { state?: AgentState; live?: LiveSource } {
  const store = useSyncExternalStore(subscribe, () => (row === undefined ? undefined : stores.get(row)));
  const state = useSyncExternalStore(store?.subscribe ?? never, () => store?.shown());
  if (!store || !state) return NONE;
  return { state, live: { subscribe: store.subscribe, get: store.live } };
}
