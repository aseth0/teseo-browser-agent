// Messages between the side panel and the service worker (chrome.runtime Port "agent").
import type { AutoInjectKind } from '../context/auto-inject';
import type { LoopEvent } from './agent-loop';
import type { Decision } from '../policy/engine';
import type { KeptText } from './kept-results';
import type { ContextItem } from './messages';
import type { WatchSettings } from '../watches/store';
import type { SettingsEdit } from '../storage/settings-edit';
import type { CaptureKind } from '../capture/protocol';
import type { InteractionKind } from './interaction-kinds';
import type { PageKeys } from '../shortcuts/keys';
import type { PanelMessage, PanelRow, PanelRowState, StartedAgent } from '../manager/protocol';
import type { AccessRequest, ActionDetail, CallUsage, AutoAttachCheck, JSONSchema, Message, Part, SystemMemory, ThinkingLevel, Tool, ToolMatch, TurnPhase, UserReply, UserRequest, WindowSource } from './types';

export const PORT_NAME = 'agent';

// One-off request (runtime.sendMessage) for the tool catalog shown in the panel:
// { type: LIST_TOOLS, tabId? } → { tools } | { error }. With a tabId it includes the tools that page
// offers (WebMCP).
export const LIST_TOOLS = 'browser-agent:list-tools';
interface ListToolsRequest {
  type: typeof LIST_TOOLS;
  tabId?: number;
}
// From the extension's pages: { type: SUMMARIZE, providerId, model, transcript, maxWords } →
// { summary } | { error }: earlier turns summarized for a compaction (context/compaction).
export const SUMMARIZE = 'browser-agent:summarize';
export interface SummarizeRequest {
  type: typeof SUMMARIZE;
  providerId: string;
  model: string;
  transcript: string;
  earlier?: string; // the summary an earlier compaction left, as the transcript has it: goes first, never cut
  maxWords: number;
  masked?: boolean; // the conversation went through the word blacklist (word-blacklist/gate): the summary does too
  conversationId?: string; // the conversation summarized: "{{conversationId}}" in its request (ChatRequest)
  instructions?: string; // for this summary (chat.compact): after the request's own rules
}
export type ListToolsReply = { tools: ToolInfo[] } | { error: string };
export type SummarizeReply = { summary: string } | { error: string };
// From the Agents Panel: a room's agents asked whether they would answer a message that names nobody → who said yes and
// who said no, by name, or { error } (background/room-poll).
export const ROOM_POLL = 'browser-agent:room-poll';
export type RoomPollReply = { yes: string[]; no: string[] } | { error: string };
// From the panel, as a conversation starts: the MCP servers are connected before its first message,
// and those that had failed are tried again (mcp/manager connect).
export const MCP_CONNECT = 'browser-agent:mcp-connect';
// Broadcast by the background when the catalog has more tools (an MCP server finished connecting).
export const TOOLS_CHANGED = 'browser-agent:tools-changed';

// From the panel: a tab watch started by the user, or cancelled (background/watches).
export const WATCH_START = 'browser-agent:watch-start';
export const WATCH_CANCEL = 'browser-agent:watch-cancel';
// From the panel: a script running in the background (background/scripts) stopped, or what it asks answered:
// `reply` by the question's kind (what a chat's port takes for it).
export const SCRIPT_STOP = 'browser-agent:script-stop';
export const SCRIPT_ANSWER = 'browser-agent:script-answer';

// From a tab's own side panel, inside the click on the chat's pin: the window's panel opens in its place
// (core/side-panel openWindowPanel) → { opened }.
export const OPEN_WINDOW_PANEL = 'browser-agent:open-window-panel';
// From the window's side panel where the browser hosts it in a tab (Vivaldi), inside the click on Float
// on this page: the background closes it (core/side-panel closeWindowPanel) → { closed }.
export const CLOSE_WINDOW_PANEL = 'browser-agent:close-window-panel';
// The window's side panel where the browser hosts it in a tab (Vivaldi), on its own port to the
// background (background/panel-windows): whether it shows, once connected and whenever that changes.
export const WINDOW_PANEL_PORT = 'window-panel';
export interface WindowPanelState {
  windowId: number;
  shown: boolean;
}
// Broadcast by a worker that has just started: those panels connect again (until then it knows none).
export const PANEL_HELLO = 'browser-agent:panel-hello';
// From the toolbar popup, before any click: whether the window's side panel shows → { shown }.
export const PANEL_SHOWN = 'browser-agent:panel-shown';

// What waits for the user (background/alerts), for the toolbar popup, from the extension's pages only:
// { type: WAITING_LIST } → { items }; an action answered there, Allow this once or Deny, as its card's plain
// buttons ({ answered }); the chat that waits shown, as a click on its notification ({ shown }). Broadcast
// by the background whenever what waits changes ({ type: WAITING_CHANGED }, nothing in it): the popup asks again.
export const WAITING_LIST = 'browser-agent:waiting-list';
export const WAITING_ANSWER = 'browser-agent:waiting-answer';
export const WAITING_OPEN = 'browser-agent:waiting-open';
export const WAITING_CHANGED = 'browser-agent:waiting-changed';
export interface WaitingItem {
  id: string;
  kind: InteractionKind;
  message: string; // as its notification says it
  from?: string; // who asks, when not Browser (an agent)
  answerable: boolean; // an action that Allow or Deny answers from the popup
  at: number; // when it was asked
}

// The model's notifications to the user (user.notify: background/user-notices), listed in storage.session
// (tools/user/notices). From the toolbar popup: the conversation of one shown → { shown }; one dismissed. From a
// chat, as its conversation comes on screen: those of it are seen.
export const NOTICE_OPEN = 'browser-agent:notice-open';
export const NOTICE_DISMISS = 'browser-agent:notice-dismiss';
export const NOTICE_SEEN = 'browser-agent:notice-seen';
// From the background to the extension's pages (ui/useShowsConversation), answered only by the one that shows that
// conversation: with `inWindow`, only while it is on screen in that window ({}); without, where its chat is.
export const CHAT_SHOWING = 'browser-agent:chat-showing';
export interface ChatPlace {
  tabId?: number;
  windowId?: number;
  sidePanel?: boolean; // the side panel, or the chat floating on that tab: opened, or unfolded, there
}

// The tabs the DevTools engine or a recording has the debugger attached to (devtools/cdp): asked by a chat
// ({ type } → { tabs }), and broadcast by the background on every attach and detach ({ type, tabs }).
export const DEVTOOLS_STATUS = 'browser-agent:devtools-status';

// From the toolbar popup, inside the click: a screenshot of the tab into the chat (background/capture-host),
// the side panel opened first when it is to get it → { started }.
export const CAPTURE = 'browser-agent:capture';
// From the page, once a section dragged on it is captured (capture/page askToOpenChat), inside the gesture
// the drag left: the side panel opened for it → { opened } (or it took the capture already).
export const CAPTURE_OPEN_CHAT = 'browser-agent:capture-open-chat';
// A key set in Settings → Shortcuts, pressed in a page (entrypoints/page-keys) or in one of the
// extension's own pages: its command run as its browser shortcut runs it (background/shortcuts).
export const PAGE_KEY = 'browser-agent:page-key';
// From a page's script (entrypoints/page-keys, in any frame), or one of the extension's own pages:
// { type: PAGE_KEYS } → { keys }, the keys set in Settings → Shortcuts (background/page-values).
export const PAGE_KEYS = 'browser-agent:page-keys';
// From the background to the tabs' scripts (tabs.sendMessage, every frame), when a value they ask for
// changed: { type: PAGE_VALUES_CHANGED, changed }. They ask for it again (core/page-values); nothing is
// answered. A place's change goes only to the tabs of its site.
export const PAGE_VALUES_CHANGED = 'browser-agent:page-values-changed';
export type PageValue = 'widgetSettings' | 'widgetPlace' | 'widgetActions' | 'pageKeys';
// From a chat's history, for a conversation open in the Agents Panel: the page that has it shows its row
// and comes to the front → { shown } (no page answers: none has it).
export const SHOW_IN_MANAGER = 'browser-agent:show-in-manager';
// From a chat's recent sessions, for a conversation open in another chat: the background brings that chat to the
// front, wherever it is (background/show-open-chat) → { shown } (false: no chat that has it answered).
export const SHOW_OPEN_CHAT = 'browser-agent:show-open-chat';
// From the background, for the Agents Panel's tools (agents/panel), to the page that has the chat's row
// (`parent`); no page answers: none has it.
// Start an agent in a new row under it, on a new tab at `url`, given `message` → { row } or { tooMany }.
export const PANEL_START = 'browser-agent:panel-start';
// How the rows it started are (all, or `rows`) → { rows }.
export const PANEL_ROWS = 'browser-agent:panel-rows';
// Give one of them `message` as its next message → { when } or { noRow: its rows }; a stopped one goes on
// on its tab first, or → { stopped: its row's title } when it cannot.
export const PANEL_SEND = 'browser-agent:panel-send';
// From the extension's pages, inside the click that changed a setting: the change, stored by the
// background on the settings as stored (storage/settings updateSettings) with the page's stamp, so
// that it is stored even when the page closes right after → { ok } | { error }. It carries the keys
// and headers changed: only the background takes it, and nothing logs it.
export const SETTINGS_EDIT = 'browser-agent:settings-edit';

// The one-off messages above, and what each is answered with (core/runtime).
export type CoreMessage =
  | ListToolsRequest
  | SummarizeRequest
  | { type: typeof ROOM_POLL; roomId: string; message: string }
  | { type: typeof TOOLS_CHANGED }
  | { type: typeof MCP_CONNECT }
  | { type: typeof WATCH_START; settings: WatchSettings }
  | { type: typeof WATCH_CANCEL; id: string }
  | { type: typeof SCRIPT_STOP; id: string }
  | { type: typeof SCRIPT_ANSWER; reply: ScriptReply }
  | { type: typeof OPEN_WINDOW_PANEL; tabId: number; windowId: number }
  | { type: typeof CLOSE_WINDOW_PANEL; windowId: number }
  | { type: typeof PANEL_HELLO }
  | { type: typeof PANEL_SHOWN; windowId: number }
  | { type: typeof DEVTOOLS_STATUS; tabs?: number[] }
  | { type: typeof WAITING_LIST }
  | { type: typeof WAITING_ANSWER; id: string; allow: boolean }
  | { type: typeof WAITING_OPEN; id: string }
  | { type: typeof WAITING_CHANGED }
  | { type: typeof NOTICE_OPEN; id: string }
  | { type: typeof NOTICE_DISMISS; id: string }
  | { type: typeof NOTICE_SEEN; conversationId: string }
  | { type: typeof CHAT_SHOWING; conversationId: string; inWindow?: number }
  | { type: typeof CAPTURE; kind: CaptureKind; tabId: number; windowId: number }
  | { type: typeof CAPTURE_OPEN_CHAT }
  | { type: typeof PAGE_KEY; command: string }
  | { type: typeof PAGE_KEYS }
  | { type: typeof PAGE_VALUES_CHANGED; changed: PageValue[] }
  | { type: typeof SETTINGS_EDIT; edit: SettingsEdit; stamp: string }
  | { type: typeof SHOW_IN_MANAGER; conversationId: string }
  | { type: typeof SHOW_OPEN_CHAT; conversationId: string }
  | { type: typeof PANEL_START; parent: string; agentId?: string; agentName: string; message: PanelMessage; max: number; callId?: string }
  | { type: typeof PANEL_ROWS; parent: string; rows?: string[] }
  | { type: typeof PANEL_SEND; parent: string; row: string; message: PanelMessage };
export interface CoreReplies {
  [LIST_TOOLS]: ListToolsReply;
  [SUMMARIZE]: SummarizeReply;
  [ROOM_POLL]: RoomPollReply;
  [TOOLS_CHANGED]: void;
  [MCP_CONNECT]: void;
  [WATCH_START]: { ok: true } | { error: string };
  [WATCH_CANCEL]: void;
  [SCRIPT_STOP]: void;
  [SCRIPT_ANSWER]: void;
  [OPEN_WINDOW_PANEL]: { opened: boolean };
  [CLOSE_WINDOW_PANEL]: { closed: boolean };
  [PANEL_HELLO]: void;
  [PANEL_SHOWN]: { shown: boolean };
  [DEVTOOLS_STATUS]: { tabs: number[] };
  [WAITING_LIST]: { items: WaitingItem[] };
  [WAITING_ANSWER]: { answered: boolean };
  [WAITING_OPEN]: { shown: boolean };
  [WAITING_CHANGED]: void;
  [NOTICE_OPEN]: { shown: boolean };
  [NOTICE_DISMISS]: void;
  [NOTICE_SEEN]: void;
  [CHAT_SHOWING]: ChatPlace;
  [CAPTURE]: { started: boolean };
  [SHOW_IN_MANAGER]: { shown: boolean };
  [SHOW_OPEN_CHAT]: { shown: boolean };
  [PANEL_START]: { row: string } | { tooMany: number };
  [PANEL_ROWS]: { rows: PanelRow[] };
  [PANEL_SEND]: { when: 'now' | 'later' } | { noRow: string[] } | { stopped: string };
  [CAPTURE_OPEN_CHAT]: { opened: boolean };
  [PAGE_KEY]: void;
  [PAGE_KEYS]: { keys: PageKeys };
  [PAGE_VALUES_CHANGED]: void;
  [SETTINGS_EDIT]: { ok: true } | { error: string };
}

export interface ToolInfo {
  name: string;
  description: string;
  inputSchema: JSONSchema;
  source: Tool['source'];
  group?: string;
  effect: Tool['effect'];
  repeatable?: boolean;
  via?: Tool['via'];
}

export type PanelToBackground =
  // tabId: the tab the panel considers "the page"; includePage: attach its context (noSelection:
  // without its selected text).
  // agentId: the agent it runs as (Settings → Agents); none: Browser.
  // contextWindow: the window the panel counts on for the model (its meter's, else Settings → Compaction's);
  // contextWindowSource: where it comes from (none: an older panel, taken as known).
  // wordBlacklist: the user turned the word blacklist on (true) or off (false) in this conversation (word-blacklist/gate).
  // kept: the files attached to the last message that were cut, whole, for tools.read_more (core/kept-results).
  // userTab: the tab the user is on, when it is not tabId (the window's side panel).
  // runId: the panel's number for this run, sent back on every event of it (RunTagged); none: an older panel.
  // startsInChat: the agents it starts (agent.start) work in the background of this chat (not one of the Agents Panel's).
  // temporary: the conversation is not kept in the history, nor are those of the agents it starts.
  // wantsTitle: the first message the user writes in a chat of their own: the model names the conversation (background/session-title).
  // maxSteps: its step limit, for this run only (Continue ▾ at the step limit, core/limits stepsAllowed); none: the default.
  | { type: 'run'; runId?: number; maxSteps?: number; history: Message[]; providerId: string; model: string; tabId?: number; includePage: boolean; noSelection?: boolean; thinking?: ThinkingLevel; conversationId?: string; agentId?: string; skip?: AutoInjectKind[]; contextWindow?: number; contextWindowSource?: WindowSource; wordBlacklist?: boolean; kept?: KeptText[]; userTab?: { tabId: number; title?: string; url?: string }; panelRow?: string; projectId?: string; roomTask?: number; startsInChat?: boolean; ownTab?: boolean; temporary?: boolean; sentAt?: number; lead?: TurnPhase[]; wantsTitle?: boolean } // projectId: the Agents Panel's project the chat is of (projects/store), or room (rooms/store); roomTask: the task of that room's board its agent works on (rooms/board); panelRow: the Agents Panel's row the user started, whose chat runs (agents/panel); sentAt: when the panel sent it (Date.now()); lead: the turn's phases the panel measured before it (core/phases)
  | { type: 'stop' }
  // Sent periodically while a run is active: each message resets the MV3 service worker's
  // ~30 s idle timer, which otherwise kills it while waiting for a confirmation or a slow model.
  | { type: 'keepalive' }
  | { type: 'confirm-reply'; id: string; decision: Decision; comment?: string; edits?: Record<string, string> } // edits: the values edited on the card, by field
  | { type: 'access-reply'; id: string; granted: boolean }
  | { type: 'user-reply'; id: string; reply: UserReply }
  | { type: 'more-steps-reply'; id: string; more: boolean }
  // The user took this plan away while a run goes (its user.plan call's id).
  | { type: 'plan-dismissed'; id: string }
  // Stops an agent started in the background that works, or takes one that does not out of the list
  // (its tab closed, its place free again). No row: all of them (the chat left their conversation).
  | { type: 'agent-stop'; row?: string }
  // The user writes to an agent started in the background, from its session: it reads it now, or once its turn
  // ends; one whose turn was stopped goes on with it.
  // `parts`: what goes with it (images, files attached), as in a message of the chat.
  | { type: 'agent-say'; row: string; text: string; parts?: Part[] }
  // The chat opened this conversation: a run of it going on away (the floating chat's page reloaded)
  // comes back to it, with 'resume'.
  | { type: 'attach'; conversationId: string }
  // Whether the chat shows now, as it opens its port and each time that changes (background/session-alerts).
  | ({ type: 'view' } & ChatView);

// An answer to what a run asked the user, by its question's kind.
export type ScriptReply = Extract<PanelToBackground, { type: 'confirm-reply' | 'access-reply' | 'user-reply' | 'more-steps-reply' }>;

// Whether a chat shows: its page visible (and, floating, not folded); the window it is in; whether it is
// one of the Agents Panel's chats (its questions alert as that panel's agent waiting).
export interface ChatView {
  shown: boolean;
  windowId?: number;
  agentsPanel?: boolean;
}

// An event as the port carries it: with the number of the run it belongs to (its 'run' message's runId),
// so the panel drops those of a run it has left. None: an older worker, or a run sent without one.
export type RunTagged = BackgroundToPanel & { runId?: number };

export type BackgroundToPanel =
  | LoopEvent
  // Context (site skills, page) attached to the last user message. The panel stores it in the
  // history so later requests resend the exact same message (append-only history).
  | { type: 'context'; items: ContextItem[] }
  // The memory part of the system prompt from this turn on, kept in your latest message
  // (core/messages keepSystemMemory) so later turns send the same system prompt.
  | { type: 'system-memory'; memory: SystemMemory }
  // The tab the chat's agent moved to (background/agent-tab): browser.switch_to_tab's, or the one a run with no
  // page (ownTab) opened for its first call that works on a page. The chat works on it from then on, where it
  // can follow (the window's side panel, the Agents Panel), and its row of the Agents Panel with it.
  | { type: 'own-tab'; tabId: number }
  // What the agent is doing before the model answers (e.g. "Reading ::todoist/today…").
  | { type: 'status'; text: string }
  // A phase of the turn as it starts, changes or ends (core/phases), for the chat and Layers.
  | { type: 'phase'; phase: TurnPhase }
  // What the auto-attach of saved conversations found for the last user message (for the views).
  | { type: 'auto-attach'; check: AutoAttachCheck }
  // Which tool groups the last user message matched and was offered (tools/match; kept in it).
  | { type: 'tool-match'; match: ToolMatch }
  // A write action waits for the user's decision (answered with 'confirm-reply').
  // problem and edited: asked again, the values the user edited could not be saved (policy/engine).
  // row: asked by an agent started in the background of this chat (StartedAgent), not by the turn: it
  // waits whatever the turn does; the same on the other questions.
  | { type: 'confirm'; id: string; tool?: string; summary: string; details?: ActionDetail[]; host: string; once?: true; reads?: true; agent?: string; problem?: string; edited?: Record<string, string>; row?: string } // agent: who asks, when not Browser; once: no site policy to offer, reads: but "read freely" (policy/engine)
  // A tool needs a permission only the user can grant from the panel (answered with 'access-reply').
  | ({ type: 'access'; id: string; row?: string } & AccessRequest)
  // A tool asks the user (tools/user), answered with 'user-reply'; or the question is over without
  // an answer from the panel (e.g. the element was picked on the page).
  | { type: 'user-request'; id: string; request: UserRequest; row?: string }
  | { type: 'user-closed'; id: string }
  // A sub-agent ran out of steps (agent.ask): go on with as many again? (answered with 'more-steps-reply').
  | { type: 'more-steps'; id: string; agent: string; steps: number; row?: string }
  // The agents this chat started in the background (agent.start outside the Agents Panel), as they are
  // now: all of them, each time one changes, and every few seconds while one works. Not a run's: taken
  // whatever run the chat is at.
  | { type: 'agents'; agents: StartedAgent[] }
  // One of them finished, failed or has waited for the user a while, and no agent.wait was told: for the
  // chat to send as a notice once no turn runs (manager/notices). `state`: which, for the chat's line.
  | { type: 'agent-notice'; row: string; state: PanelRowState; text: string; shown: string; conversation?: string } // conversation: its own, once saved
  // What one of them does, for its session shown in the chat (sidepanel/started-stores): its conversation
  // as a turn of it starts, or as it is for a chat that takes the session over (`working`: a turn runs);
  // then its turn's events as they come; then that its turn ended (`stopped`: by the user).
  | { type: 'agent-session'; row: string; conversation: string; history: Message[]; working: boolean }
  | { type: 'agent-event'; row: string; event: Extract<LoopEvent, { type: 'text-delta' | 'reasoning-delta' | 'message' | 'usage' | 'notice' | 'error' }> }
  | { type: 'agent-end'; row: string; stopped?: boolean }
  // A model call of one of them: counted in the session's totals, as a sub-agent's.
  | { type: 'agent-usage'; usage: CallUsage }
  // What a sub-agent is doing for an agent.ask call (callId), as it does it (agents/ask);
  // `steps`: a script tool's steps, not an agent's run.
  | { type: 'sub'; callId: string; agent: string; steps?: true; event: LoopEvent }
  // Taken over (attach): a plan taken away in the chat that left, among what was sent since.
  | { type: 'plan-dismissed'; id: string }
  // A tool call's result as it ended (core/agent-loop onResult), before the step's results message:
  // kept by the panel for a Stop meanwhile (core/messages markStopped).
  | { type: 'tool-result'; result: Part }
  // Taken over (attach): the history the run started from; what it sent since follows, as it did.
  | { type: 'resume'; history: Message[] };
