// The conversation's state (agent-state) kept outside React, so that what streams in does not
// re-render the whole chat: the chat renders everything but `live` and the sub-agents' streamed text
// (`subs[…].live`), which change on every token, and only what shows them reads them (useLive, and a
// sub-agent's run, ui/chat/ToolCallView).
import { useSyncExternalStore } from 'react';
import type { LiveSegment, SubRun } from '../../core/live';
import { agentReducer, type AgentAction, type AgentState } from './agent-state';

// What streams right now, and in which conversation (useHistory keeps it when another replaces it);
// `subs`: what each sub-agent running streams, by the call it answers.
interface LiveSnapshot {
  conversationId: string;
  segments: LiveSegment[];
  subs: Record<string, LiveSegment[]>;
}

export interface LiveSource {
  subscribe(onChange: () => void): () => void;
  get(): LiveSnapshot;
}

export function createAgentStore(initial: AgentState) {
  let state = initial;
  let shown = initial; // the state as of its last change other than to what streams (its `live` and its sub-agents' text are stale)
  let live: LiveSnapshot = { conversationId: initial.conversationId, segments: initial.live, subs: subsLive(initial.subs) };
  const listeners = new Set<() => void>();
  return {
    dispatch(action: AgentAction) {
      const next = agentReducer(state, action);
      if (next === state) return;
      state = next;
      if (!sameButLive(shown, next)) shown = next;
      if (next.live !== live.segments || next.conversationId !== live.conversationId || !sameLives(live.subs, next.subs)) {
        live = { conversationId: next.conversationId, segments: next.live, subs: subsLive(next.subs) };
      }
      for (const notify of [...listeners]) notify();
    },
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return () => void listeners.delete(onChange);
    },
    // For useSyncExternalStore: the same object while nothing but `live` changed.
    shown: () => shown,
    live: () => live,
  };
}

const sameButLive = (a: AgentState, b: AgentState) =>
  (Object.keys(b) as (keyof AgentState)[]).every((k) => (k === 'live' ? true : k === 'subs' ? sameButSubsText(a.subs, b.subs) : a[k] === b[k]));

// The sub-agents' runs, their streamed text aside: the chat shows whether one is thinking or writing
// (subRunStatus), not what it writes.
const streamShape = (live: LiveSegment[]) => live.map((s) => s.kind).join();
function sameButSubsText(a: Record<string, SubRun>, b: Record<string, SubRun>): boolean {
  if (a === b) return true;
  const ids = Object.keys(b);
  return ids.length === Object.keys(a).length && ids.every((id) => {
    const was = a[id];
    const now = b[id]!;
    return was === now || (!!was && was.agent === now.agent && was.messages === now.messages && streamShape(was.live) === streamShape(now.live));
  });
}

const subsLive = (subs: Record<string, SubRun>) => Object.fromEntries(Object.entries(subs).map(([id, run]) => [id, run.live]));
const sameLives = (lives: Record<string, LiveSegment[]>, subs: Record<string, SubRun>) => {
  const ids = Object.keys(subs);
  return ids.length === Object.keys(lives).length && ids.every((id) => lives[id] === subs[id]!.live);
};

// Nothing streams, ever (a conversation that is only shown).
export function noLive(conversationId: string): LiveSource {
  const snapshot: LiveSnapshot = { conversationId, segments: [], subs: {} };
  return { subscribe: () => () => undefined, get: () => snapshot };
}

export const useLive = (source: LiveSource): LiveSegment[] => useSyncExternalStore(source.subscribe, source.get).segments;
