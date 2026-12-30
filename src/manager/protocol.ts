// The agent manager's page and its chats (each an iframe of the chat app, sidepanel.html?tab=…&manager)
// talk with window.postMessage, on the extension's own origin only: the chat tells what it is doing
// as it changes (MANAGER_STATUS); the page asks it to stop its run before removing it (MANAGER_STOP),
// and the chat says once it has (MANAGER_STOPPED): removed while it runs, its run would go on away.
// A chat hidden by another row's selection is told (MANAGER_HIDDEN): it stops dictating. A chat started
// by another (agents/panel) is given its task and messages to send, in order, as it can (MANAGER_SAY).
// Every chat is told the tabs the other rows work on (MANAGER_TAKEN): its tab picker does not offer them.
// The project a chat is of, chosen in it or on its row, is told to the other (MANAGER_IN_PROJECT).
// A chat started by another's agent.start tells its run as it goes (MANAGER_RUN); the page gives it to the
// chat that started it (MANAGER_CHILD_RUN), which shows it under that call: to see, never sent to its model.
// What it asks the user (its cards) goes with it: answered in the chat that started it, the answer goes back
// to it the same way (MANAGER_CHILD_ANSWER to the page, MANAGER_ANSWER to it). Every other chat tells its
// cards alone the same way (MANAGER_RUN with no messages): the page's Home answers them (MANAGER_ANSWER). A room's
// moderator tells its whole conversation with them: the page draws the room's channel from it (rooms/channel).
// A room's moderator asked for a new conversation (its New conversation) asks the page, which clears the
// room's board and opens it anew (MANAGER_NEW_ROOM_CONVERSATION).
import type { LiveSegment } from '../core/live';
import type { PanelToBackground } from '../core/protocol';
import type { Message, Votes } from '../core/types';

export const MANAGER_STATUS = 'browser-agent:manager-status';
export const MANAGER_STOP = 'browser-agent:manager-stop';
export const MANAGER_STOPPED = 'browser-agent:manager-stopped';
export const MANAGER_HIDDEN = 'browser-agent:manager-hidden';
export const MANAGER_SAY = 'browser-agent:manager-say';
export const MANAGER_TAKEN = 'browser-agent:manager-taken';
export const MANAGER_IN_PROJECT = 'browser-agent:manager-in-project';
export const MANAGER_RUN = 'browser-agent:manager-run';
export const MANAGER_CHILD_RUN = 'browser-agent:manager-child-run';
export const MANAGER_CHILD_ANSWER = 'browser-agent:manager-child-answer';
export const MANAGER_ANSWER = 'browser-agent:manager-answer';
export const MANAGER_NEW_ROOM_CONVERSATION = 'browser-agent:manager-new-room-conversation';

// storage.session: { conversationId, at }: a conversation the page is to open, as it opens or then (a click on
// what the model notified of it: background/user-notices).
export const MANAGER_SHOW = 'managerShow';

// The model a chat talks to, chosen for it.
export interface ChosenModel {
  providerId: string;
  model: string;
}

// An answer to one of its cards, as its own chat would send it.
export type CardAnswer = Extract<PanelToBackground, { type: 'confirm-reply' | 'access-reply' | 'user-reply' | 'more-steps-reply' }>;

// A started chat's run: its messages after the task it was given, what streams now, and whether a turn runs.
export interface ChildRun {
  messages: Message[];
  live: LiveSegment[];
  working: boolean;
  confirmations?: unknown[]; // its cards waiting for the user (sidepanel/agent-state Confirmation)
}

// As the floating chat tells its widget: waiting for the user (a card), working, or neither.
export type ChatActivity = 'idle' | 'working' | 'waiting';

export interface ManagerStatus {
  state: ChatActivity;
  said: boolean; // the conversation has a message (idle then reads "Done")
  conversationId: string;
  title: string;
  tabId?: number; // the page it works on
  noPage?: true; // None chosen in its tab picker: it works on no page (its row's tab let go)
  url?: string;
  pageTitle?: string;
  step: number; // the model request of the turn, out of maxSteps
  maxSteps: number;
  lastTool?: string; // the turn's last tool call
  turnStartedAt?: number;
  agentId?: string; // none: Default
  agentName: string;
  model: string;
  given: number; // the messages the page gave it (MANAGER_SAY) that it has sent
  answer?: string; // its last reply, while no turn runs
  failed?: boolean; // its last turn ended in an error (none: it did not, or a build before it)
  stepLimit?: boolean; // its last turn stopped at its step limit, unanswered: Continue waits for the user
  stoppedByUser?: boolean; // its last turn was stopped by the user (its Stop): the agent that started it is told it cannot go on
  saved?: boolean; // its conversation is kept in the history (none: the history is off, or it is temporary)
}

// How a row started by another chat is, as agent.wait says it: answered (done), failed (its turn ended in
// an error), waiting for the user (a card, or its step limit), working (or not yet at the messages it was
// given), or stopped (from the last time the page was open).
export type PanelRowState = 'done' | 'failed' | 'waiting' | 'working' | 'stopped';

// What the panel's page says of one of the rows a chat started (PANEL_ROWS).
export interface PanelRow {
  row: string;
  agent: string;
  state: PanelRowState;
  step?: number;
  maxSteps?: number;
  answer?: string; // its last reply, once it has read every message it was given
  conversation?: string; // its conversation's id, once saved in the history (history.read reads it)
}

// An agent a chat started in the background (agent.start outside the Agents Panel: background/started-agents),
// as that chat shows it in its top bar's panel of agents started: a row as agent.wait says it, with what the
// Agents Panel's list says of one.
export interface StartedAgent extends Omit<PanelRow, 'answer'> {
  title: string; // its task, as given
  agentId?: string; // its agent (none: Browser), for its session shown as a chat with it
  calls?: number; // the tool calls it made so far
  tokens?: number; // the input tokens of its model requests so far
  lastTool?: string; // its turn's last tool call
  since: number; // when its turn started, or ended
  stepAt?: number; // while it works: when it last did something (a tool called, a tool's result, its turn's start)
  on?: 'model' | 'tool'; // and what it waits for since
  error?: string; // why it failed
  tabId?: number; // its own tab, while it has one
  callId?: string; // the agent.start call that started it: the chat shows its run under it
}

export type ChatToManager =
  | { type: typeof MANAGER_STATUS; status: ManagerStatus }
  | { type: typeof MANAGER_STOPPED }
  | { type: typeof MANAGER_IN_PROJECT; projectId?: string }
  | ({ type: typeof MANAGER_RUN } & ChildRun)
  | { type: typeof MANAGER_CHILD_ANSWER; callId: string; answer: CardAnswer } // to the row it started by that call
  | { type: typeof MANAGER_NEW_ROOM_CONVERSATION }; // a room's moderator: its room starts over, once the user confirms in the page
// A message an agent of the panel gives a chat it started: as the model gets it, and as the chat (and its
// row's title) shows it: the task or message alone.
export interface PanelMessage {
  text: string;
  shown: string;
  title?: string; // its row's title, when not what it shows (a brief: its task); none in rows saved before
  votes?: Votes; // to a room's moderator: which of its agents would answer it (rooms/poll)
  notice?: boolean; // the panel tells the chat an agent it started answered, failed or waits for the user (manager/notices)
}

export type ManagerToChat =
  | { type: typeof MANAGER_STOP }
  | { type: typeof MANAGER_HIDDEN }
  | ({ type: typeof MANAGER_SAY } & PanelMessage)
  | { type: typeof MANAGER_TAKEN; tabs: number[] } // the tabs the page's other rows work on
  | { type: typeof MANAGER_IN_PROJECT; projectId?: string } // none: out of any project
  | ({ type: typeof MANAGER_CHILD_RUN; callId: string; agent: string } & ChildRun) // the run of one it started, under that call
  | { type: typeof MANAGER_ANSWER; answer: CardAnswer }; // the user answered one of its cards in the chat that started it

// A chat of the page, working on that tab with that agent (none: Default), going on with that saved
// conversation (none: a new one).
// `row`: its key, which its runs carry (agents/panel); `parent`: the row that started it (its chat gets no
// panel tools); `project`: the project a conversation it starts is of; `model`: the one it starts with, chosen
// for it (none: its agent's, or the settings').
export function chatUrl(tabId: number | undefined, agentId?: string, conversationId?: string, row?: { key: string; parent?: string; project?: string; room?: string; task?: number; model?: ChosenModel }): string {
  const params = [
    tabId !== undefined && `tab=${tabId}`,
    'manager',
    agentId && `agent=${encodeURIComponent(agentId)}`,
    conversationId && `conversation=${encodeURIComponent(conversationId)}`,
    row && `row=${encodeURIComponent(row.key)}`,
    row?.parent && `parent=${encodeURIComponent(row.parent)}`,
    row?.project && `project=${encodeURIComponent(row.project)}`,
    row?.room && `room=${encodeURIComponent(row.room)}`,
    row?.task !== undefined && `task=${row.task}`,
    row?.model && `provider=${encodeURIComponent(row.model.providerId)}&model=${encodeURIComponent(row.model.model)}`,
  ];
  return `sidepanel.html?${params.filter(Boolean).join('&')}`;
}
