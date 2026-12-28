// What a chat is given to send by itself, in order, as soon as it can (sidepanel/manager-chat useManagerSays):
// in the Agents Panel, the task and messages of the agent that started it and the notices of those it
// started (MANAGER_SAY); in any other chat, the notices of the agents it started in the background
// (background/started-agents, from its port). One chat per page: kept for the page. No DOM here: the
// chat's actions use it too.
import type { PanelMessage, PanelRowState } from '../../manager/protocol';

// Outside the Agents Panel, only the notices of the agents this chat started in the background come here
// (givenNotice, from its port): `aside`, with the state told, for the chat's line.
export type Given = PanelMessage & { aside?: true; state?: PanelRowState; conversation?: string };
export const given = { queue: [] as Given[], sent: 0, notices: 0, opened: false, sending: false, version: 0, listeners: new Set<() => void>() };
export const changed = () => {
  given.version++;
  for (const l of given.listeners) l();
};
export const subscribe = (l: () => void) => {
  given.listeners.add(l);
  return () => given.listeners.delete(l);
};
export const isNoticeState = (s: PanelRowState): s is 'done' | 'failed' | 'waiting' => s === 'done' || s === 'failed' || s === 'waiting';

// The chat goes on by itself again: what woke it since the user last wrote no longer counts.
export function wakeAgain(): void {
  if (!given.notices) return;
  given.notices = 0;
  changed();
}

// A notice of an agent this chat started in the background (background/started-agents), to send in turn.
export function givenNotice(notice: { text: string; shown: string; state: PanelRowState; conversation?: string }): void {
  given.queue.push({ ...notice, notice: true, aside: true });
  changed();
}

// Another conversation was opened in this chat: those notices were the one before's.
export function dropNotices(): void {
  if (!given.queue.some((m) => m.aside)) return;
  given.queue = given.queue.filter((m) => !m.aside);
  changed();
}

