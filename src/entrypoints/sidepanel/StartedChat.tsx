// The session of an agent this chat's agent started in the background, opened over the chat (from its row
// in the top bar's panel of agents started, or from its notice in the conversation): the chat itself (Chat), showing that agent's
// conversation in place of the chat's, under a band that says you are in a sub-agent's session, which, and
// brings you back to the chat as it was. The top bar's button of the chat's agents stays there, the row of
// this one marked in its panel: a click on another shows that one's session. What it does comes from the background as it happens
// (started-stores). What you write there goes to it as written; Stop stops its turn, and writing to it again
// makes it go on. The chat's own choices (tools, MCP, model, thinking) are those of that agent there: the
// settings are seen with it as the chat's agent (as a chat of the Agents Panel sees its own), and a change
// reaches it from its next turn after the chat's agent runs again. One the chat no longer lists, or told nothing of since the page loaded, shows as the
// history keeps it, to read only.
import { useEffect, useMemo, useState } from 'react';
import { browser } from 'wxt/browser';
import type { ImagePayload, Message, Part, SentText } from '../../core/types';
import { SettingsContext, useSettingsContext } from '../../ui/settings-context';
import { OwnModelContext, ownAgentSettings } from './manager-chat';
import { loadConversation, onConversationsChanged, type Conversation } from '../../history/store';
import { plainTitle } from '../../history/title-links';
import type { StartedAgent } from '../../manager/protocol';
import { Chat } from './Chat';
import { noLive } from './agent-store';
import { useStartedSession } from './started-stores';
import { startedText, waitingText } from './StartedAgents';
import { showTab } from './tab-picker';
import type { Agent } from './useAgent';
import type { PageTarget } from './usePageTarget';

const nothing = () => {};
const unsent = () => false;
const NO_USAGE = { calls: 0, input: 0, output: 0 };

// That agent's session as a conversation of the chat: its state from the background, its cards among the
// chat's, and what the chat does with a conversation turned to it (send: write to it; stop: its turn).
function useStartedAgent(main: Agent, started: StartedAgent | undefined, saved: Conversation | null | undefined, conversationId: string): { agent: Agent; readOnly: boolean } {
  const { state, live } = useStartedSession(started?.row);
  const { confirmations, respond, respondAccess, respondUser, respondMore, sayStarted, stopStarted } = main;
  return useMemo(() => {
    const row = started?.row;
    const readOnly = !state || row === undefined;
    // As the chat sends a message of yours: its text, with what you attached to it.
    const send = (text: string | SentText, _opts?: unknown, _pageSkipped?: Message['pageSkipped'], _base?: Message[], images: ImagePayload[] = [], attached: Part[] = []): boolean => {
      if (readOnly) return false;
      sayStarted(row, typeof text === 'string' ? text : text.text, [...images.map((i) => ({ type: 'image' as const, ...i })), ...attached]);
      return true;
    };
    const history = state?.history ?? saved?.history ?? [];
    const agent: Agent = {
      conversationId: state?.conversationId ?? conversationId, history, live: live ?? noLive(conversationId), subs: state?.subs ?? {}, results: state?.results ?? [], started: [],
      busy: state?.busy ?? false, compacting: false, status: state?.status ?? '', error: state?.error ?? '', notices: state?.notices ?? [], stepLimit: null,
      confirmations: row === undefined ? [] : confirmations.filter((c) => c.row === row), usage: state?.usage ?? NO_USAGE, phases: [],
      send, resume: unsent, regenerate: unsent, stop: () => row !== undefined && stopStarted(row), respond, respondAccess, respondUser, respondMore,
      reset: nothing, open: nothing, stopStarted: nothing, sayStarted: nothing, compact: () => history, setCompacting: nothing, dismissPlan: nothing, setChapter: nothing,
    };
    return { agent, readOnly };
  }, [state, live, started?.row, saved, conversationId, confirmations, respond, respondAccess, respondUser, respondMore, sayStarted, stopStarted]);
}

// The tab it works on, as a page of the chat: where it is now, with no choice of another.
function useTabPage(tabId: number | undefined): PageTarget {
  const [tab, setTab] = useState<{ url?: string; title?: string }>({});
  useEffect(() => {
    if (tabId === undefined) return setTab({});
    let current = true;
    const read = () => void browser.tabs.get(tabId).then((t) => current && setTab({ url: t.url, title: t.title }), () => current && setTab({}));
    const onUpdated = (id: number) => id === tabId && read();
    read();
    browser.tabs.onUpdated.addListener(onUpdated);
    return () => {
      current = false;
      browser.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [tabId]);
  return useMemo(() => ({ ...(tabId !== undefined && { tabId }), ...tab, access: tabId === undefined ? 'none' : /^https?:/.test(tab.url ?? '') ? 'ok' : 'restricted', grant: async () => {} }), [tabId, tab]);
}

interface Props {
  main: Agent; // the chat's own conversation
  conversationId: string; // the sub-agent's
  back: string; // the chat's agent, to go back to
  voice?: boolean; // the message box's 🎤, as the chat has it
  onClose: () => void;
}

const NO_CHOICE = { current: null };
const keepAgent = () => {};

export function StartedChat({ main, conversationId, back, voice, onClose }: Props) {
  const started = main.started.find((a) => a.conversation === conversationId);
  // The settings with that agent as the chat's (none: Browser); its agent is not one to change there.
  const outer = useSettingsContext();
  const agentId = started?.agentId;
  const settings = useMemo(() => ownAgentSettings(outer, { agentId }, NO_CHOICE, keepAgent), [outer, agentId]);
  const known = !!useStartedSession(started?.row).state;
  // Without its state from the background: as the history keeps it, read again each time it is saved.
  // undefined: not read yet; null: not in the history (deleted since).
  const [saved, setSaved] = useState<Conversation | null>();
  useEffect(() => {
    if (known) return;
    let current = true;
    const read = () => void loadConversation(conversationId).then((c) => current && setSaved(c ?? null), () => undefined);
    read();
    const off = onConversationsChanged(read);
    return () => {
      current = false;
      off();
    };
  }, [conversationId, known]);
  const { agent, readOnly } = useStartedAgent(main, started, saved, conversationId);
  const page = useTabPage(started?.tabId);
  const [now, setNow] = useState(() => Date.now());
  const going = started?.state === 'working' || started?.state === 'waiting';
  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [going]);
  const name = started?.agent ?? saved?.agent ?? 'Agent';
  const title = started?.title ?? (saved ? plainTitle(saved.title) : '');
  const sub = useMemo(() => ({ name, readOnly }), [name, readOnly]);
  const doing = started ? [startedText(started, now), waitingText(started, now)].filter(Boolean).join(' · ') : saved === null ? 'no longer in the history' : 'no longer listed here: read only';
  return (
    <div className="overlay-panel started-chat" role="dialog" aria-label={`Session of the sub-agent ${name}: ${title}`} onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && onClose()}>
      <div className="started-band">
        <button onClick={onClose} title={`Back to the chat with ${back}`}>← {back}</button>
        <span className="started-band-who" title={`${name} · ${title}`}>↳ Sub-agent <strong>{name}</strong> · {title}</span>
        <span className="started-band-doing" role="status">{started && <span className={`session-dot ${started.state}`} aria-hidden="true" />}{doing}</span>
        {started?.tabId !== undefined && <button className="link-button" onClick={() => void showTab(started.tabId!).catch(() => undefined)} title="Bring its own tab to the front">Its tab ↗</button>}
      </div>
      <SettingsContext.Provider value={settings}>
        <OwnModelContext.Provider value={null}>
          <Chat agent={agent} page={page} voice={voice} sub={sub} />
        </OwnModelContext.Provider>
      </SettingsContext.Provider>
    </div>
  );
}
