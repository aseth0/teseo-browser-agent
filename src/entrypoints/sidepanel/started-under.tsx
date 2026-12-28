// Under an agent.start call, the run of the agent it started, as it goes: the same view as an agent.ask
// call's (ui/chat SubRunView). Only to see: the model of the chat is told only its answer (agent.wait, a
// notice). Its row (Agents Panel) or its session (the top bar's agents) keeps the whole of it too.
// - In the side panel and the chat on a page: its session as the background tells it (started-stores),
//   found by the call in the chat's list of those started (StartedAgent.callId).
// - In a chat of the Agents Panel: as its row's chat tells the page, and the page tells this one
//   (manager/protocol MANAGER_CHILD_RUN), kept here by the call while the page lives. What it asks the user
//   (its cards) shows in this chat too, by its own (ChildCards); answered here, the answer goes to it.
import { createContext, useContext, useSyncExternalStore } from 'react';
import { isObject } from '../../core/util';
import { MANAGER_CHILD_ANSWER, MANAGER_CHILD_RUN, type CardAnswer, type ChatToManager, type ChildRun, type StartedAgent } from '../../manager/protocol';
import { ConfirmationCards } from './ConfirmCards';
import type { Confirmation } from './agent-state';
import { DisplayContext, SubRunView } from '../../ui/ChatMessages';
import { useStartedSession } from './started-stores';

// The agents the chat started (its strip's list).
export const StartedListContext = createContext<StartedAgent[]>([]);

const never = () => () => undefined;

export function StartedUnder({ callId }: { callId: string }) {
  const started = useContext(StartedListContext).find((a) => a.callId === callId);
  const { state, live } = useStartedSession(started?.row);
  const streaming = useSyncExternalStore(live?.subscribe ?? never, () => live?.get());
  const display = useContext(DisplayContext);
  if (!started || !state) return null;
  const run = { agent: started.agent, messages: state.history.slice(1), live: streaming?.conversationId === state.conversationId ? streaming.segments : [] };
  return <SubRunView run={run} agentRun running={state.busy} keepOpen={display.subAgentTrace === 'open'} className="started-run" />;
}

type PanelRun = Omit<ChildRun, 'confirmations'> & { agent: string; confirmations: Confirmation[] };
const panelRuns = new Map<string, PanelRun>();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

// What the page tells of a run, read: one that is not one is left out.
export function childRunOf(data: unknown): ({ callId: string } & PanelRun) | undefined {
  if (!isObject(data) || data.type !== MANAGER_CHILD_RUN) return undefined;
  const { callId, agent, messages, live, working, confirmations } = data;
  if (typeof callId !== 'string' || !callId || typeof agent !== 'string' || !Array.isArray(messages) || !Array.isArray(live) || typeof working !== 'boolean') return undefined;
  return { callId, agent, messages: messages as PanelRun['messages'], live: live as PanelRun['live'], working, confirmations: cardsOf(confirmations) };
}

// Kept as the page tells them: only the page itself, on the extension's own origin.
export function listenChildRuns(): () => void {
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const run = childRunOf(e.data);
    if (!run) return;
    const { callId, ...rest } = run;
    panelRuns.set(callId, rest);
    allRuns = [...panelRuns];
    for (const l of [...listeners]) l();
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

export function PanelRunUnder({ callId }: { callId: string }) {
  const run = useSyncExternalStore(subscribe, () => panelRuns.get(callId));
  const display = useContext(DisplayContext);
  if (!run) return null;
  return <SubRunView run={run} agentRun running={run.working} keepOpen={display.subAgentTrace === 'open'} className="started-run" />;
}

// The cards of the agents this chat started, each under who asks: answered here, the answer goes to that
// agent's chat (through the page), which takes the card away and tells this one so.
let allRuns: [string, PanelRun][] = [];
const runsNow = () => allRuns;
const toPage = (message: ChatToManager) => window.parent.postMessage(message, location.origin);

export function ChildCards() {
  const runs = useSyncExternalStore(subscribe, runsNow);
  const asking = runs.filter(([, r]) => r.confirmations.length);
  if (!asking.length) return null;
  return (
    <>
      {asking.map(([callId, r]) => {
        const send = (answer: CardAnswer) => toPage({ type: MANAGER_CHILD_ANSWER, callId, answer });
        return <AskingCards key={callId} agent={r.agent} confirmations={r.confirmations} send={send} />;
      })}
    </>
  );
}

// Another chat's cards, under who asks, answered by `send` (to that chat, which takes them away and tells so):
// in the chat that started it (ChildCards), and on a room's board (manager/RoomBoard).
export function AskingCards({ agent, confirmations, send, head = true }: { agent: string; confirmations: Confirmation[]; send: (answer: CardAnswer) => void; head?: boolean }) {
  const named = confirmations.map((c) => (c.kind === 'action' && !c.agent ? { ...c, agent } : c));
  return (
    <div className="child-cards" aria-label={`${agent} asks you`}>
      {head && <div className="muted small">↳ {agent} asks you</div>}
      <ConfirmationCards
        agent={{
          confirmations: named,
          respond: (id, decision, comment, edits) => send({ type: 'confirm-reply', id, decision, comment, ...(edits && { edits }) }),
          respondAccess: (id, granted) => send({ type: 'access-reply', id, granted }),
          respondUser: (id, reply) => send({ type: 'user-reply', id, reply }),
          respondMore: (id, more) => send({ type: 'more-steps-reply', id, more }),
        }}
      />
    </div>
  );
}

// The cards a chat told the page (its MANAGER_RUN), read: those that are not cards are left out.
export const cardsOf = (confirmations: unknown): Confirmation[] =>
  Array.isArray(confirmations) ? confirmations.filter((c): c is Confirmation => isObject(c) && typeof c.id === 'string' && typeof c.kind === 'string') : [];
