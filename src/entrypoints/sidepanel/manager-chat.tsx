// A chat of the agent manager's page (sidepanel.html?tab=…&manager): its agent and model are its own,
// never the settings' (the side panel's, and every other chat's). The agent comes from its URL (chosen
// in the page) and changes with the chat's picker or "Make tool"; the model starts as the one its URL says
// (chosen in the page), else the agent's (or the settings' when the agent has none), and changes with the chat's model picker. Each run carries
// them (useSendPipeline), as it carries the side panel's.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Settings } from '../../storage/settings';
import { activeTarget } from '../../storage/settings-select';
import type { Message, SentText, Votes } from '../../core/types';
import { DEFAULT_MAX_STEPS, limit } from '../../core/limits';
import { loadConversation, onConversationsChanged, titleOf, type Conversation } from '../../history/store';
import { useStableCallback } from '../../ui/useStableCallback';
import { agentLabel } from '../../agents/profiles';
import { lastAnswer } from '../../agents/ask';
import { browserAsAgent } from '../../agents/builtins';
import { FULL, MANAGER, MANAGER_AGENT, MANAGER_CHILD, MANAGER_CONVERSATION, MANAGER_MODEL, MANAGER_PANEL_ROW, MANAGER_ROOM, MANAGER_TASK } from '../../ui/floating-frame';
import { listenChildRuns } from './started-under';
import { ROOM_WAKES, changeBoard, withUserWrote } from '../../rooms/board';
import { bestEffort } from '../../core/errors';
import { heldConversations } from '../../history/held';
import { MANAGER_ANSWER, type ChosenModel, MANAGER_NEW_ROOM_CONVERSATION, MANAGER_RUN, MANAGER_SAY, MANAGER_STATUS, type CardAnswer, MANAGER_STOP, MANAGER_STOPPED, MANAGER_TAKEN, type ChatToManager, type ManagerStatus } from '../../manager/protocol';
import { useActiveAgent } from './AgentPicker';
import { changed, given, isNoticeState, subscribe, wakeAgain } from './given';
import type { Agent } from './useAgent';
import { PANEL_TAB, type PageTarget } from './usePageTarget';
import { SettingsContext, useSettingsContext, type SettingsValue } from '../../ui/settings-context';
import { applySettingsChange, type SettingsChange } from '../../ui/useSettings';

export interface ManagerChoice {
  agentId?: string; // none: Default
  model?: ChosenModel; // none: the agent's, or the settings'
}

// The chat's model, when chosen in it, and how it chooses one (none outside the agent manager).
export const OwnModelContext = createContext<{ model?: ChosenModel; pick: (providerId: string, model: string) => void } | null>(null);

// The chat's agent (none: Browser) and the provider and model it talks to: the agent's, or in the agent
// manager the chat's own once chosen. `talkedTo`: the agent as the history and the agent manager name it.
export function useChatTarget(settings: Settings) {
  const { agents, agent: profile } = useActiveAgent(settings);
  const own = useContext(OwnModelContext);
  const { provider, model } = activeTarget(settings, own?.model ?? profile);
  const talkedTo = { ...(profile && { id: profile.id }), name: agentLabel(profile ?? browserAsAgent(settings)) };
  return { agents, profile, own, provider, model, talkedTo };
}

// The settings as the chat sees them: with its own agent.
const overlaySettings = (s: Settings, choice: ManagerChoice): Settings => ({ ...s, activeAgentId: choice.agentId });

// A change the chat makes, split: its agent goes to the chat (another agent, the model of the one before
// with it), the rest to the settings, which keep their own agent. `global`: none when only the agent
// changed, or nothing.
export function splitChange(prev: Settings, choice: ManagerChoice, change: SettingsChange): { choice: ManagerChoice; global: Settings | undefined } {
  const seen = overlaySettings(prev, choice);
  const next = applySettingsChange(seen, change);
  const agentId = next.activeAgentId;
  const own: ManagerChoice = agentId === choice.agentId ? choice : { agentId };
  const unchanged = next === seen || (typeof change !== 'function' && Object.keys(change).every((k) => k === 'activeAgentId'));
  return { choice: own, global: unchanged ? undefined : { ...next, activeAgentId: prev.activeAgentId } };
}

// The settings as a chat with its own agent sees them (`choice`), and how it changes them: its agent (and
// model) go to `choose`, the rest to the settings. `latest`: the choice made last, also in this tick.
export function ownAgentSettings(outer: SettingsValue, choice: ManagerChoice, latest: { readonly current: ManagerChoice | null }, choose: (c: ManagerChoice) => void): SettingsValue {
  const { save: outerSave } = outer;
  const now = () => latest.current ?? choice;
  const save = (change: SettingsChange) => {
    if (typeof change !== 'function') {
      const { activeAgentId: _agent, ...rest } = change;
      const split = splitChange(outer.settings, now(), change);
      if (split.choice !== now()) choose(split.choice);
      return split.global ? outerSave(rest) : Promise.resolve();
    }
    // Applied on the latest settings (useSettings), at once: an unchanged result is not saved.
    return outerSave((prev) => {
      const split = splitChange(prev, now(), change);
      if (split.choice !== now()) choose(split.choice);
      return split.global ?? prev;
    });
  };
  return { settings: overlaySettings(outer.settings, choice), save, update: (change) => void save(change).catch(() => undefined) };
}

// Around the chat in the agent manager, or full-screen in a tab: the settings with its own agent, and its
// own model. In a tab, it starts with the settings' agent (the side panel's).
export function ManagerScope({ children }: { children: ReactNode }) {
  const outer = useSettingsContext();
  const [choice, setChoice] = useState<ManagerChoice>(() => ({ agentId: FULL ? outer.settings.activeAgentId : MANAGER_AGENT, ...(MANAGER_MODEL && { model: MANAGER_MODEL }) }));
  // The latest choice, also one made in this tick: the next change builds on it.
  const latest = useRef(choice);
  const choose = useCallback((next: ManagerChoice) => {
    latest.current = next;
    setChoice(next);
  }, []);
  const value = useMemo(() => ownAgentSettings(outer, choice, latest, choose), [outer, choice, choose]);
  const model = useMemo(() => ({ model: choice.model, pick: (providerId: string, model: string) => choose({ ...latest.current, model: { providerId, model } }) }), [choice.model, choose]);
  return (
    <SettingsContext.Provider value={value}>
      <OwnModelContext.Provider value={model}>{children}</OwnModelContext.Provider>
    </SettingsContext.Provider>
  );
}

// How far the turn is: the model request it is at (the answers since your last message, and the one
// coming while it runs), and the last tool it called.
export function turnProgress(history: Message[], busy: boolean): { step: number; lastTool?: string } {
  const turn = history.slice(history.findLastIndex((m) => m.role === 'user') + 1).filter((m) => m.role === 'assistant');
  const lastTool = turn.flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_call' ? [p.name] : []))).at(-1);
  return { step: Math.min(turn.length + (busy ? 1 : 0), DEFAULT_MAX_STEPS), ...(lastTool && { lastTool }) };
}

// Its last turn ended by the user's Stop (not by a message sent at once, which goes on with it).
const stoppedByUser = (history: Message[]) => {
  const last = history.at(-1);
  return !!last?.stopped && !last.interrupted;
};

// What the chat tells its page.
export function managerStatus(
  chat: { conversationId: string; history: Message[]; busy: boolean; waiting: boolean; given: number; error?: string; stepLimit?: number | null; saved?: boolean },
  page: Pick<PageTarget, 'tabId' | 'url' | 'title' | 'unassigned'>,
  agent: { id?: string; name: string },
  model: string,
  turnStartedAt: number | undefined,
): ManagerStatus {
  return {
    state: chat.waiting ? 'waiting' : chat.busy ? 'working' : 'idle',
    said: chat.history.length > 0,
    conversationId: chat.conversationId,
    title: titleOf(chat.history),
    tabId: page.tabId,
    ...(page.unassigned && page.tabId === undefined && { noPage: true }),
    url: page.url,
    pageTitle: page.title,
    ...turnProgress(chat.history, chat.busy),
    maxSteps: DEFAULT_MAX_STEPS,
    turnStartedAt,
    agentId: agent.id,
    agentName: agent.name,
    model,
    given: chat.given,
    ...(!chat.busy && { answer: lastAnswer(chat.history) }),
    ...(!chat.busy && !chat.waiting && !!chat.error && { failed: true }),
    ...(!chat.busy && !chat.waiting && !chat.error && chat.stepLimit != null && { stepLimit: true }),
    ...(chat.saved && { saved: true }),
    ...(!chat.busy && !chat.waiting && stoppedByUser(chat.history) && { stoppedByUser: true }),
  };
}

// In the agent manager, a row made to go on with a saved conversation (chatUrl's `conversation`): it
// opens once loaded, unless another chat has it open by then (history/held); then the chat starts anew.
export function useManagerConversation(open: (conv: Conversation) => void): void {
  const onLoaded = useStableCallback(open);
  useEffect(() => {
    const id = MANAGER_CONVERSATION;
    if (!MANAGER || !id) return;
    let current = true;
    void bestEffort(
      (async () => {
        try {
          if ((await heldConversations()).has(id)) return;
          const conv = await loadConversation(id);
          if (conv && current) onLoaded(conv);
        } finally {
          opened(); // what the page gives it may go now: into it, not a conversation of its own
        }
      })(),
      'manager-conversation',
    );
    return () => {
      current = false;
    };
  }, [onLoaded]);
}

// The messages the page gave this chat (MANAGER_SAY: an agent of the panel that started it, agents/panel),
// to send in order as soon as it can, and how many went (its status says it: the page knows from it
// when the chat has read them all). One chat per page: kept for the page. Notices (manager/notices) wake
// it at most Settings → Limits' times until the user writes again; past that, the next one waits for that.
// `opened`: the saved conversation it goes on with (MANAGER_CONVERSATION), if any, was opened (or could not be).
if (MANAGER)
  window.addEventListener('message', (e) => {
    const data = e.data as { type?: unknown; text?: unknown; shown?: unknown; notice?: unknown; votes?: Votes } | undefined;
    if (e.origin !== location.origin || e.source !== window.parent || data?.type !== MANAGER_SAY || typeof data.text !== 'string' || typeof data.shown !== 'string') return;
    given.queue.push({ text: data.text, shown: data.shown, ...(data.notice === true && { notice: true }), ...(data.votes && { votes: data.votes }) });
    changed();
  });

const useGiven = () => useSyncExternalStore(subscribe, () => given.sent);

// The tabs the page's other rows work on (MANAGER_TAKEN), as it told last: the tab picker does not offer
// them (two agents would drive the same page). None outside the agent manager.
const taken = { tabs: [] as readonly number[], listeners: new Set<() => void>() };
if (MANAGER)
  window.addEventListener('message', (e) => {
    const data = e.data as { type?: unknown; tabs?: unknown } | undefined;
    if (e.origin !== location.origin || e.source !== window.parent || data?.type !== MANAGER_TAKEN || !Array.isArray(data.tabs)) return;
    const tabs = data.tabs.filter((t): t is number => Number.isInteger(t));
    if (tabs.length === taken.tabs.length && tabs.every((t, i) => t === taken.tabs[i])) return;
    taken.tabs = tabs;
    for (const l of taken.listeners) l();
  });
const subscribeTaken = (l: () => void) => {
  taken.listeners.add(l);
  return () => taken.listeners.delete(l);
};
export const useTakenTabs = (): readonly number[] => useSyncExternalStore(subscribeTaken, () => taken.tabs);

function opened(): void {
  given.opened = true;
  changed();
}

// The user sent a message of their own: notices may wake the chat again (a room's moderator: as many
// times again, its board told).
export function userSpoke(): void {
  if (MANAGER_ROOM) void bestEffort(changeBoard(MANAGER_ROOM, (b) => ({ board: withUserWrote(b), result: undefined })), 'room-board');
  wakeAgain();
}

// Whether what the page gives this chat may go, as far as its page goes: once its tab is known (the task
// goes with the page it was started on); at once in a row with no page (an agent started with none, no
// tab in its URL); and still once its tab was closed: it goes on without a page, as a message the user
// writes does, rather than hold what it was given for ever.
export function useGivenPageReady(tabId: number | undefined, noPage = MANAGER && PANEL_TAB === undefined): boolean {
  const [known, setKnown] = useState(false);
  useEffect(() => {
    if (tabId !== undefined) setKnown(true);
  }, [tabId]);
  return known || tabId !== undefined || noPage;
}

// Sends the next message given, once `ready` (no turn runs, nor compaction); `send` says whether it went
// (at once, or once it has made sure this chat may run: a promise).
// A notice goes marked (Part from): the chat draws it as a line, and it does not count as the user writing.
export function useManagerSays(ready: boolean, send: (message: SentText) => boolean | undefined | Promise<boolean | undefined>): void {
  const version = useSyncExternalStore(subscribe, () => given.version);
  useEffect(() => {
    const next = given.queue[0];
    if (!ready || given.sending || next === undefined || (MANAGER_CONVERSATION && !given.opened) || (next.notice && given.notices >= (MANAGER_ROOM ? ROOM_WAKES : limit('panelNotices')))) return;
    const went = (ok: boolean | undefined) => {
      if (!ok || given.queue[0] !== next) return;
      given.queue.shift();
      given.sent++;
      if (next.notice) given.notices++;
      changed();
    };
    const sent = send({ text: next.text, shown: next.shown, ...(next.votes && { votes: next.votes }), ...(next.notice && { from: 'panel' as const }), ...(next.state && isNoticeState(next.state) && { noticeState: next.state }), ...(next.conversation && { noticeOf: next.conversation }) });
    if (!(sent instanceof Promise)) return went(sent);
    given.sending = true;
    void sent.then(
      (ok) => {
        given.sending = false;
        went(ok); // refused: tried again when the chat is ready anew
      },
      () => {
        given.sending = false;
      },
    );
  }, [ready, version, send]);
}

const RUN_TOLD_MS = 250; // a started chat tells its run at most this often while it streams

// A chat started by another's agent.start: its run, told to the page as it goes (for the chat that
// started it to show it under that call), at most every RUN_TOLD_MS, and at once when a turn starts or
// ends or its cards change. A room's moderator tells its conversation the same way, whole: the page shows it in the
// room's channel (manager/RoomChannel). Any other chat of the page tells its cards alone, as they change (Home shows
// them). Cards answered in the page come back here (MANAGER_ANSWER).
const tellsRun = () => MANAGER_CHILD || !!MANAGER_ROOM;
// A started one's: without its task. A room's (its moderator's, an agent's of it): whole, what it was asked says when.
const runMessages = (history: Message[]) => (MANAGER_ROOM || MANAGER_TASK !== undefined ? history : history.slice(1));
function useChildRunTold(agent: Agent): void {
  const { history, busy, live, confirmations } = agent;
  const latest = useRef({ history, busy, confirmations });
  latest.current = { history, busy, confirmations };
  useEffect(() => {
    if (!tellsRun()) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tell = () => {
      timer = undefined;
      const now = live.get();
      toPage({ type: MANAGER_RUN, messages: runMessages(latest.current.history), live: now.segments, working: latest.current.busy, confirmations: latest.current.confirmations });
    };
    const soon = () => {
      timer ??= setTimeout(tell, RUN_TOLD_MS);
    };
    const off = live.subscribe(soon);
    soon();
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, [live, history]);
  useEffect(() => {
    if (tellsRun()) toPage({ type: MANAGER_RUN, messages: runMessages(latest.current.history), live: busy ? live.get().segments : [], working: busy, confirmations });
    else if (MANAGER) toPage({ type: MANAGER_RUN, messages: [], live: [], working: busy, confirmations });
  }, [busy, live, confirmations]);
  const answer = useStableCallback((a: CardAnswer) => {
    if (!latest.current.confirmations.some((c) => c.id === a.id)) return; // answered here meanwhile
    if (a.type === 'confirm-reply') agent.respond(a.id, a.decision, a.comment, a.edits);
    else if (a.type === 'access-reply') agent.respondAccess(a.id, a.granted);
    else if (a.type === 'user-reply') agent.respondUser(a.id, a.reply);
    else agent.respondMore(a.id, a.more);
  });
  useEffect(() => {
    if (!MANAGER) return undefined;
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: unknown; answer?: CardAnswer } | undefined;
      if (e.origin !== location.origin || e.source !== window.parent || data?.type !== MANAGER_ANSWER || !data.answer || typeof data.answer.id !== 'string') return;
      answer(data.answer);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [answer]);
}

const SAVE_WAIT_MS = 2000; // how long a chat asked to stop waits for its turn to be saved

const toPage = (message: ChatToManager) => window.parent.postMessage(message, location.origin);

// A room's moderator: its New conversation is the page's to do (it asks the user, clears the board, opens it anew).
export const newRoomConversation = (): void => toPage({ type: MANAGER_NEW_ROOM_CONVERSATION });

// In the agent manager: tells the page what the chat is doing as it changes, and stops its run when
// the page asks (before removing it). Nothing elsewhere.
// `saved`: its conversation is kept in the history (the history is on, and it is not a temporary one).
export function useManagerStatus(agent: Agent, page: PageTarget, saved: boolean): void {
  const { settings } = useSettingsContext();
  const { model, talkedTo } = useChatTarget(settings);
  // When the run started, set as it starts (not while rendering).
  const [startedAt, setStartedAt] = useState<number>();
  useEffect(() => setStartedAt(agent.busy ? Date.now() : undefined), [agent.busy]);
  const status = managerStatus(
    { conversationId: agent.conversationId, history: agent.history, busy: agent.busy, waiting: agent.confirmations.length > 0, given: useGiven(), error: agent.error, stepLimit: agent.stepLimit, saved },
    page,
    talkedTo,
    model,
    startedAt,
  );
  const said = JSON.stringify(status);
  useEffect(() => {
    if (MANAGER) toPage({ type: MANAGER_STATUS, status: JSON.parse(said) as ManagerStatus });
  }, [said]);
  useChildRunTold(agent);
  // A chat that starts agents: their runs, as the page tells them, under its agent.start calls.
  useEffect(() => (MANAGER_PANEL_ROW !== undefined ? listenChildRuns() : undefined), []);
  const { busy, stop } = agent;
  // Asked to stop while a turn ran: said once that turn is saved (useHistory saves it when it ends), or
  // after a while (not saved: history off, temporary): the page then removes the chat.
  const [stopping, setStopping] = useState(false);
  useEffect(() => {
    if (!MANAGER) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== window.parent || (e.data as { type?: unknown })?.type !== MANAGER_STOP) return;
      if (!busy) return toPage({ type: MANAGER_STOPPED });
      stop();
      setStopping(true);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [busy, stop]);
  useEffect(() => {
    if (!stopping || busy) return;
    const done = () => {
      clearTimeout(t);
      off();
      toPage({ type: MANAGER_STOPPED });
    };
    const off = onConversationsChanged(done);
    const t = setTimeout(done, SAVE_WAIT_MS);
    return () => {
      clearTimeout(t);
      off();
    };
  }, [stopping, busy]);
}
