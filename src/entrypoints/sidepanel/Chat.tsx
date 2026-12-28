import { AutoInjectMenu } from './AutoInjectMenu';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { PhasesView, TurnDiagramKind } from '../../storage/settings-types';
import { createPortal } from 'react-dom';
import { MAKE_TOOL_MESSAGE, type Recording } from '../../recording/recording';
import { ChatActionsContext, LiveContext, RecalledContext, StartedRunContext, SubRunsContext, toolResultsById, turnCuts, UnderCallsContext } from '../../ui/ChatMessages';
import { McpButton, ToolsButton } from '../../ui/Tools';
import { IconButton, PAGE_ICON } from '../../ui/icons';
import { Icon } from '../../ui/chat-icons';
import { OverflowBar } from '../../ui/OverflowBar';
import { openOptions } from '../../ui/open-options';
import { agentLabel, agentOffers, agentStore, browserAgentLabel, callableAgents } from '../../agents/profiles';
import { BUILDER_ID } from '../../core/builder-ids';
import { onDemandGroups, onDemandNames } from '../../tools/load';
import { groupsFor } from '../../tools/match';
import { hasCreateGroup, isEmptyAgent } from '../../agents/builtins';
import { AgentPicker } from './AgentPicker';
import { AgentCards } from './AgentCards';
import { MANAGER, MANAGER_PANEL_ROW, MANAGER_ROOM } from '../../ui/floating-frame';
import { ChildCards, PanelRunUnder, StartedListContext, StartedUnder } from './started-under';
import { AttachButtons, AttachmentStrip } from './Attachments';
import { ConfirmationCards } from './ConfirmCards';
import { ContextMeter } from './ContextMeter';
import { HistoryView } from './HistoryView';
import type { ComposerHandle } from './MentionComposer';
import { MentionsHelp } from './MentionsHelp';
import { ModelPicker, useContextWindow } from './ModelPicker';
import { PageBar } from './PageBar';
import { BlacklistChip, useWordBlacklist } from './BlacklistChip';
import { chatBlacklistState, wentMasked } from '../../word-blacklist/gate';
import { maskedItems, ReplacedContext } from '../../ui/chat/replaced';
import { SessionRefsContext } from '../../ui/chat/contexts';
import { ChapterContents } from '../../ui/chat/ChapterViews';
import { NO_SESSION_REFS, sessionRefs } from '../../session-store/items';
import { sessionStoreOf, sessionStoreOn } from '../../session-store/settings';
import { RecordingReview } from './RecordingReview';
import { RecordingChip } from './RecordingChip';
import { DevtoolsChip } from './DevtoolsChip';
import { ChatStatusLines } from './ChatStatusLines';
import { ComposerArea } from './ComposerArea';
import { DictateButton, DictationLines } from './Dictation';
import { useDictation } from './useDictation';
import { useStableCallback } from '../../ui/useStableCallback';
import { QueuedStrip } from './QueuedStrip';
import { ScriptAsks } from './ScriptsMenu';
import { ScriptsHereProvider, ScriptsUnder } from './ScriptUnder';
import { StartedAsks, StartedButton, cardsBesideStarted } from './StartedAgents';
import { StartedChat } from './StartedChat';
import { useSendPipeline } from './useSendPipeline';
import { renderOf, RenderSelector } from './RenderSelector';
import { useAgentTools } from './useAgentTools';
import { useCompaction } from './useCompaction';
import { useAttachments } from './useAttachments';
import { isAudioPayload, type AudioPayload } from '../../audio/protocol';
import { CHAT_ATTACH, isImagesPayload, type ImagesPayload } from '../../capture/protocol';
import { HANDOFF_MS } from '../../core/handoff';
import { useHandoff } from './useHandoff';

// What the popup, a shortcut or the background hands to the message box: images, or a tab's audio.
const isAttachPayload = (p: unknown): p is ImagesPayload | AudioPayload => isImagesPayload(p) || isAudioPayload(p);
import { useRecording } from './useRecording';
import { useFollowScroll } from './useFollowScroll';
import { foldTurnsOf } from '../../ui/chat/fold';
import { FoldContext, useFold } from '../../ui/chat/useFold';
import { withMakeTool } from './make-tool';
import { SelectionChip } from './SelectionChip';
import { useSpeakButtons } from './useSpeakButtons';
import { useAutoRead } from './useAutoRead';
import { SiteMatches } from './SiteMatches';
import { ThinkingSelector } from './ThinkingSelector';
import { PREVIEW_ID, type Agent } from './useAgent';
import { PlanButton } from './UserCards';
import { LiveStream } from './LiveStream';
import type { PageTarget } from './usePageTarget';
import { useSettingsContext } from '../../ui/settings-context';
import { latestPlan, planShown } from '../../tools/user/shapes';
import { useAutoInjectSkip } from './useAutoInjectSkip';
import { useRecallState } from './composer/useRecallState';
import { pageToggleOf, usePageSelection } from './usePageSelection';
import { newRoomConversation, useChatTarget } from './manager-chat';
import type { RunGate } from './useSendPipeline';

const NO_TOOLS_OFF: string[] = [];

interface Props {
  agent: Agent; // the conversation (useAgent, or a preview)
  page: PageTarget; // the page the agent works on
  queued?: QueuedMessage; // a message to send as soon as its agent is the one chosen
  toWrite?: { at: number; text: string }; // put in the message box, before what is there, for you to send
  onOpenMemory?: () => void; // the memory panel (a message's memory chip)
  topbar?: HTMLElement | null; // where the DevTools chip goes (none in a preview)
  autoInjectTo?: HTMLElement | null; // where the auto-inject menu goes: the top bar, joined to memory, history and bookmarks
  startedTo?: HTMLElement | null; // where the button of the agents it started goes: the top bar's left (StartedAgents)
  voice?: boolean; // the message box's 🎤 (modes ChatChrome)
  runGate?: RunGate; // floating on a page: what lets a run of the pinned conversation go (useSendPipeline)
  temporary?: boolean; // the conversation is not kept in the history: nor are those of the agents it starts
  // The chat shows the session of an agent started in the background (StartedChat), not a conversation of
  // its own: what you write goes to that agent, whose tools and model the chat's menus then are (the
  // settings it is given see that agent as the chat's). Not there: another conversation or agent, sending a
  // message again, chapters, compacting by hand. readOnly: nothing can be written to it. The button of the
  // agents started stays the chat's own, in the top bar, its row marked.
  sub?: { name: string; readOnly: boolean };
}

// A message the page widget sends (an action that opens the chat), in a new conversation.
export interface QueuedMessage {
  at: number; // which one: each is sent once
  text: string;
  shown?: string; // how the chat shows it (Part shown)
  agentId?: string; // none: Default
}

// Under an agent.start call, the run of the one it started (started-under): in a chat of the Agents Panel
// that starts agents, as the page tells it; elsewhere, as the background does.
const STARTED_UNDER = MANAGER ? (MANAGER_PANEL_ROW !== undefined ? PanelRunUnder : undefined) : StartedUnder;

export function Chat({ agent, page, queued, toWrite, onOpenMemory, topbar, autoInjectTo, startedTo, voice, runGate, temporary, sub }: Props) {
  const { settings, update: onChange } = useSettingsContext();
  const { history, live, busy, usage, reset } = agent;
  const [input, setInput] = useState('');
  // The session of an agent started in the background that is shown over the chat (StartedChat), by its
  // conversation; none once another conversation is open.
  const [reading, setReading] = useState<{ id: string; in: string }>();
  const readingId = reading?.in === agent.conversationId ? reading.id : undefined;
  const openStarted = useStableCallback((id: string) => setReading({ id, in: agent.conversationId }));
  // A recording of the page's requests (started from the toolbar popup), reviewed, then attached to the next message.
  const recorder = useRecording();
  const [recording, setRecording] = useState<Recording>();
  const composer = useRef<ComposerHandle>(null);
  useEffect(() => {
    if (toWrite) setInput((now) => (now.trim() ? `${toWrite.text}\n${now}` : toWrite.text));
  }, [toWrite]);
  const results = useMemo(() => toolResultsById(history), [history]);

  // `own`: in the agent manager, the chat's own model, once chosen.
  const { agents, profile, own, provider, model } = useChatTarget(settings);
  const { skip, setSkip, offWhy } = useAutoInjectSkip(settings, agent.conversationId);
  const { toolCatalog, pageToolNames, menuTools, toolSettings, onToolSettings } = useAgentTools(settings, onChange, page, profile, agents, { fresh: history.length ? undefined : agent.conversationId, skip });
  const contextWindow = useContextWindow(settings, onChange, provider, model);
  const compaction = useCompaction(agent, settings, contextWindow.window, { provider, model });
  const attachments = useAttachments();
  // A screenshot from the popup or a shortcut, or a tab's audio transcribed, into the message box.
  useHandoff(CHAT_ATTACH, isAttachPayload, { waitMs: HANDOFF_MS, hold: !!sub, tag: 'capture-handoff' }, ({ payload: a }) => {
    if (a.kind === 'audio') attachments.addAudio(a);
    else attachments.addImages(a.images, a.note);
  });
  const { includePage, pageWithheld, selection, noSelection, setSkippedSelection } = usePageSelection(settings, page, profile, history.length);
  const render = renderOf(settings.chatRender);
  const format = render === 'tech' || render === 'diagrams' || render === 'json' ? 'markdown' : render;
  // Your messages, for ↑ ↓ in the composer; the one shown there is marked in the conversation.
  const { promptTexts, recall, setRecall, recalled } = useRecallState(history, agent.conversationId);
  const cuts = useMemo(() => turnCuts(history), [history]);
  const plan = useMemo(() => latestPlan(history), [history]);
  const planUnderWay = !!plan && planShown(plan, history, { busy });
  const dismissPlan = useStableCallback(() => plan && agent.dismissPlan(plan.id));
  // What the next request sends as its session store reference: a badge in the chat.
  const sessionOn = sessionStoreOn(settings, skip);
  const sessionRefsNow = useMemo(() => (sessionOn ? sessionRefs(history, sessionStoreOf(settings.sessionStore)) : NO_SESSION_REFS), [sessionOn, history, settings.sessionStore]);
  // The word blacklist, as the next request would go; turned on or off by hand for one conversation (by
  // its id), until the panel is opened again.
  const wordBlacklist = useWordBlacklist();
  const [blacklistChosen, setBlacklistChosen] = useState<{ conversationId: string; choice: 'on' | 'off' }>();
  const blacklistChoice = blacklistChosen?.conversationId === agent.conversationId ? blacklistChosen.choice : undefined;
  const blacklistState = chatBlacklistState({ config: wordBlacklist.config, hasTerms: !!wordBlacklist.blacklist, providerId: provider?.id ?? '', model, history, pageUrl: page.url, chosen: blacklistChoice });
  const sentMasked = wentMasked(history);
  const replaced = useMemo(() => ({ blacklist: wordBlacklist.blacklist, masked: maskedItems(history) }), [wordBlacklist.blacklist, history]);
  // Before the return without a provider, as every hook: adding or removing the last provider must
  // not change their number.
  const { sendNow, sendInsteadNow, canSend, sendError, regenerateLatest, continueRun, stopRun, waiting } = useSendPipeline({
    agent, page, queued, runGate, provider, model, profile, includePage, noSelection, skip, blacklistChoice, input, setInput, attachments, recording, compaction, temporary, aside: !!sub,
    onSent: () => {
      setRecording(undefined);
      setSkippedSelection(undefined);
    },
  });
  // Sending while dictating stops it, and sends (or queues) once the last chunk's text is in the box.
  const dictation = useDictation({ composer, setInput, conversationId: agent.conversationId, chat: { providerId: provider?.id, model } });
  const afterDictation = useRef<() => void>(undefined);
  const whenDictated = (action: () => void) => {
    if (dictation.state === 'idle') return action();
    afterDictation.current = action;
    dictation.stop();
  };
  useEffect(() => {
    const action = afterDictation.current;
    if (dictation.state !== 'idle' || !action) return;
    afterDictation.current = undefined;
    action();
  }, [dictation.state]);
  const sendBoxNow = useStableCallback(() => whenDictated(sendNow));
  const sendBoxInstead = useStableCallback(() => whenDictated(() => sendInsteadNow()));
  const pickDiagram = useCallback((turnDiagram: TurnDiagramKind) => onChange((s) => ({ ...s, chatView: { ...s.chatView, turnDiagram } })), [onChange]);
  const pickPhasesView = useCallback((phasesView: PhasesView) => onChange((s) => ({ ...s, chatView: { ...s.chatView, phasesView } })), [onChange]);
  const speak = useSpeakButtons(settings, agents, page.tabId, agent.conversationId);
  useAutoRead(live, history, busy, agent.conversationId, settings, speak);
  // Chapters only in a conversation of yours: not in Settings → Appearance's preview.
  const setChapter = agent.conversationId === PREVIEW_ID || sub ? undefined : agent.setChapter;
  const actions = useMemo(
    () => ({ busy, regenerate: sub ? undefined : regenerateLatest, openMemory: onOpenMemory, pickDiagram, pickPhasesView, speak, setChapter, openStarted }),
    [busy, sub, regenerateLatest, onOpenMemory, pickDiagram, pickPhasesView, speak, setChapter, openStarted],
  );

  const followAlways = (settings.chatView?.autoScroll ?? 'always') === 'always';
  const below = `${agent.confirmations.length}|${agent.stepLimit ?? ''}|${agent.error ?? ''}|${sendError}`;
  const { listRef, onScroll, follow, followAtEnd, toRecalled } = useFollowScroll(history, followAlways, recalled, below);
  // A long conversation's older turns stay behind a mark (ui/chat/fold); the JSON view draws no turns.
  const folding = useFold(history, agent.conversationId, render === 'json' ? 0 : foldTurnsOf(settings.chatView), listRef);
  // The agents started from a folded turn that still work: the mark says so (their run is not drawn).
  const foldWorking = useMemo(() => {
    if (!folding.hidden || !agent.started.length) return undefined;
    const calls = new Set(history.slice(0, folding.hidden).flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_call' ? [p.id] : []))));
    const still = agent.started.filter((a) => a.state === 'working' && a.callId !== undefined && calls.has(a.callId));
    const only = still.length === 1 ? still[0]!.conversation : undefined;
    return still.length ? { count: still.length, open: only === undefined ? undefined : () => openStarted(only) } : undefined;
  }, [history, folding.hidden, agent.started, openStarted]);
  const fold = useMemo(() => ({ ...folding, working: foldWorking }), [folding, foldWorking]);
  // Your message brought back to the message box (↑ ↓), when folded: drawn, then scrolled to.
  const revealRecalled = useStableCallback(() => recalled && fold.reveal(recalled, toRecalled));
  useEffect(() => void revealRecalled(), [recalled, revealRecalled]);

  // The message box and the page bar are memoized (they re-render as you type, or with the page):
  // their props are the same while what they show is.
  // The tools offered once the model loads them, until this conversation does (tools/load): Default's
  // that create things (none while Builder has them: not in its menus), those of the servers set so, and
  // the groups your last message did not match (Settings → Tools → Matching, tools/match).
  const onDemand = useMemo(
    () => {
      const groups = onDemandGroups(settings, menuTools, { create: hasCreateGroup(profile) });
      return onDemandNames(groupsFor(history, menuTools, groups, settings), history);
    },
    [settings, menuTools, profile, history],
  );
  const composerTools = useMemo(() => agentOffers(profile, toolCatalog, agents), [profile, toolCatalog, agents]);
  // What @ offers: the agents the chat's agent may ask (agent.ask).
  const askable = useMemo(() => callableAgents(profile, agents, settings), [profile, agents, settings]);
  // And why it offers none (not for EmptyAgent, which gets no mentions).
  const noAgents = askable.length || isEmptyAgent(profile) ? undefined
    : !(profile ? profile.canAsk : settings.defaultCanAsk) ? `${profile ? agentLabel(profile) : browserAgentLabel(settings)} cannot ask other agents: switch on its Can ask in Settings → Agents.`
    : 'No agent can be asked: switch on Can be asked on one in Settings → Agents.';
  const skillsOff = offWhy('siteSkills');
  const templatesWithheld = offWhy('templates') ?? pageWithheld;
  const pageBar = useMemo(() => (
    <PageBar page={page} conversationId={agent.conversationId} profile={profile} noProject={!!sub || !!MANAGER_ROOM}
      matches={(host) => <SiteMatches page={page} host={host} profile={profile} refresh={history.length} pageTools={pageToolNames} skillsOff={skillsOff} templatesWithheld={templatesWithheld} />}
      blacklist={<BlacklistChip state={blacklistState} sentMasked={sentMasked} onChoose={(choice) => setBlacklistChosen({ conversationId: agent.conversationId, choice })} />}
      selection={selection && <SelectionChip selection={selection} off={noSelection} onToggle={() => setSkippedSelection(noSelection ? undefined : selection.text)} speak={speak} agentId={profile?.id} />}>
      <IconButton {...pageToggleOf(includePage, page)} icon={PAGE_ICON} onClick={() => onChange({ includePage: !includePage })} />
      <RenderSelector render={render} onSelect={(chatRender) => onChange({ chatRender })} />
      <PlanButton plan={plan} underWay={planUnderWay} onDismiss={dismissPlan} />
    </PageBar>
  ), [sub, page, pageToolNames, agent.conversationId, profile, skillsOff, blacklistState, sentMasked, history.length, templatesWithheld, selection, noSelection, setSkippedSelection, speak, includePage, onChange, render, plan, planUnderWay, dismissPlan]);

  if (!provider)
    return (
      <div className="empty">
        <p>Add an OpenAI-compatible provider to start chatting.</p>
        <button onClick={() => void openOptions()}>Open settings</button>
      </div>
    );

  // The reviewed recording goes with the next message, and leaves the review. One already attached
  // stays: the new one stays in the review, and the composer says why.
  const attach = (tool: boolean) => {
    if (recording) {
      attachments.say('A recording is already attached to this message: remove it to attach another.');
      return false;
    }
    setRecording(recorder.recording && { ...recorder.recording, tool });
    recorder.discard();
    return true;
  };
  const attachRecording = () => attach(false);
  // Make a tool…: the recording attached with its variables, a message asking for the tool in the box
  // (yours to send or change), and the chat with Builder when it is on (only it saves tools then).
  const attachForTool = () => attach(true);
  const makeTool = () => {
    if (!attachForTool()) return;
    setInput(withMakeTool(input, MAKE_TOOL_MESSAGE));
    if (agents.some((a) => a.id === BUILDER_ID) && profile?.id !== BUILDER_ID) onChange({ activeAgentId: BUILDER_ID });
    requestAnimationFrame(() => composer.current?.focusEnd());
  };
  // A mention picked from the empty chat's list goes at the end of the message, caret after it.
  const insertMention = (token: string) => {
    const next = `${input}${input && !/\s$/.test(input) ? ' ' : ''}${token}`;
    setInput(next);
    requestAnimationFrame(() => composer.current?.focusEnd());
  };

  return (
    // The text size (Settings → Appearance) scales the messages and the message box.
    <div className="chat" style={{ '--chat-zoom': (settings.chatView?.textSize ?? 100) / 100 } as CSSProperties}>
      {recorder.recording && (
        <RecordingReview recording={recorder.recording} anotherWaits={recorder.anotherWaits} onChange={recorder.setRecording} onDiscard={recorder.discard}
          onAttach={attachRecording} onMakeTool={makeTool} />
      )}
      <div className="messages" ref={listRef} onScroll={onScroll}>
        <FoldContext.Provider value={fold}>
        <ChapterContents history={history} scroller={listRef} />
        <ChatActionsContext.Provider value={actions}>
          <RecalledContext.Provider value={recalled}>
          <SubRunsContext.Provider value={agent.subs}>
          <UnderCallsContext.Provider value={sub ? undefined : ScriptsUnder}>
          <ScriptsHereProvider conversationId={agent.conversationId} onGrow={followAtEnd}>
          <StartedRunContext.Provider value={STARTED_UNDER}>
          <StartedListContext.Provider value={agent.started}>
          <LiveContext.Provider value={live}>
          <ReplacedContext.Provider value={replaced}>
          <SessionRefsContext.Provider value={sessionRefsNow}>
          {/* Its own per turn state (the diagram kind, what is unfolded) for each conversation. */}
          <HistoryView key={agent.conversationId} render={render} history={history} results={results} running={busy} toolCatalog={toolCatalog} skip={skip} />
          {MANAGER && !MANAGER_ROOM && !history.length && !busy && <AgentCards agents={agents} agent={profile} disabled={compaction.compacting} />}
          {!history.length && !busy && (
            <MentionsHelp tools={composerTools} disabledTools={(profile ? NO_TOOLS_OFF : settings.disabledTools) ?? []} agent={profile ? agentLabel(profile) : browserAgentLabel(settings)} model={model}
              agents={askable} mentions={settings.mentions} onInsert={insertMention} />
          )}
          </SessionRefsContext.Provider>
          </ReplacedContext.Provider>
          </LiveContext.Provider>
          </StartedListContext.Provider>
          </StartedRunContext.Provider>
          </ScriptsHereProvider>
          </UnderCallsContext.Provider>
          </SubRunsContext.Provider>
          </RecalledContext.Provider>
        </ChatActionsContext.Provider>
        </FoldContext.Provider>
        <LiveStream live={live} format={format} onShown={follow} />
        {/* A started agent's action to allow is a line under its row in the top bar's panel, and one here led by who asks; in its session, its own card. */}
        <ConfirmationCards agent={sub || !startedTo ? agent : { ...agent, confirmations: cardsBesideStarted(agent.confirmations, agent.started) }} />
        {!sub && <ScriptAsks conversationId={agent.conversationId} />}
        {!sub && startedTo && <StartedAsks agents={agent.started} confirmations={agent.confirmations} onRespond={agent.respond} />}
        {MANAGER_PANEL_ROW !== undefined && !sub && <ChildCards />}
        {/* Its phases of the turn remember the view picked on them (List or Flow), as those under your messages do. */}
        <ChatActionsContext.Provider value={actions}>
          <ChatStatusLines agent={agent} results={results} compacting={compaction.status} sendError={sendError} onContinue={continueRun} allPhases={render === 'tech'} />
        </ChatActionsContext.Provider>
      </div>

      {!MANAGER_ROOM && pageBar /* a room's moderator works on no page */}
      {/* The agents it started, at the top bar's left; in a sub-agent's session, that one's row marked. */}
      {startedTo && !sub && createPortal(
        <StartedButton agents={agent.started} current={readingId === undefined ? undefined : agent.started.find((a) => a.conversation === readingId)?.row}
          onOpen={(a) => a.conversation && openStarted(a.conversation)} onStop={agent.stopStarted} confirmations={agent.confirmations} onRespond={agent.respond} />,
        startedTo,
      )}
      {autoInjectTo && createPortal(
        <AutoInjectMenu url={page.url} skip={skip} onSkip={setSkip} />,
        autoInjectTo,
      )}
      <AttachmentStrip attachments={attachments} />
      <DevtoolsChip topbar={topbar} />
      {recording && <RecordingChip recording={recording} onRemove={() => setRecording(undefined)} onReview={() => { recorder.review(recording); setRecording(undefined); }} />}
      {readingId && <StartedChat key={readingId} main={agent} conversationId={readingId} back={profile ? agentLabel(profile) : browserAgentLabel(settings)} voice={voice} onClose={() => setReading(undefined)} />}
      <QueuedStrip items={waiting.items} canEdit={!input.trim()} onEdit={waiting.edit} onSendNow={sendInsteadNow} onRemove={waiting.remove} />
      {!sub?.readOnly && <ComposerArea placeholder={sub && `Write to ${sub.name}… (Enter sends, Shift+Enter for a new line; while it works, it waits for its turn to end)`} composer={composer} attachments={attachments} busy={busy} compacting={compaction.compacting} dictation={dictation} onSend={sendBoxNow} onStop={stopRun}
        canSend={canSend && !runGate?.off}
        box={{
          value: input, onChange: setInput, onSend: sendBoxNow, onSendNow: sendBoxInstead, prompts: promptTexts, tools: composerTools, disabledTools: profile ? NO_TOOLS_OFF : settings.disabledTools, agents: askable, noAgents,
          mentions: settings.mentions, bookmarksRoot: settings.bookmarks?.rootId, conversationId: agent.conversationId, recall, onRecall: setRecall,
        }} />}
      <DictationLines dictation={dictation} />
      {/* The model stays; narrower, the others go behind ⋯ from the left. */}
      <OverflowBar className="composer-actions" label="message box buttons" hideFrom="start" trayAbove
        items={[
          { key: 'new', node: <button className="icon-button" onClick={MANAGER_ROOM ? newRoomConversation : reset} disabled={busy || compaction.compacting || !!sub} title={sub ? "New conversation: not in a sub-agent's session (go back to the chat first)" : MANAGER_ROOM ? 'New conversation: the room starts over with an empty board' : 'New conversation'} aria-label="New conversation"><Icon name="newChat" size={16} /></button> },
          { key: 'attach', node: <AttachButtons attachments={attachments} tabId={page.tabId} /> },
          ...(voice ? [{ key: 'voice', node: <DictateButton dictation={dictation} /> }] : []),
          { key: 'tools', node: <ToolsButton tools={menuTools} settings={toolSettings} onChange={onToolSettings} onDemand={onDemand} /> },
          { key: 'mcp', node: <McpButton tools={menuTools} settings={toolSettings} onChange={onToolSettings} onDemand={onDemand} /> },
          { key: 'context', push: true, node: (
            <ContextMeter usage={usage} window={contextWindow.window} model={model} cuts={cuts} catalog={toolCatalog} ratio={compaction.ratio} assumed={contextWindow.window.tokens ? undefined : compaction.autoWindow} onSetWindow={contextWindow.set}
              compaction={{ busy: compaction.compacting, note: compaction.note, onCompact: busy || sub ? undefined : compaction.compactNow, wouldFree: compaction.wouldFree }} />
          ) },
          { key: 'thinking', node: <ThinkingSelector provider={provider} model={model} /> },
          { key: 'agent', node: <AgentPicker agents={agents} agent={profile} disabled={busy || compaction.compacting || !!sub || !!MANAGER_ROOM} /> },
        ]}
        tail={
          /* With an agent, the model chosen is the agent's; in the agent manager, the chat's. */
          <ModelPicker providerId={provider.id} model={model}
            onPick={own ? own.pick : profile && ((providerId, model) => void agentStore.update(profile.id, { providerId, model }))} />
        }
      />
    </div>
  );
}
