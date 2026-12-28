// The Agents Panel's messages to the background about scheduled tasks (background/scheduled), and the
// storage.session key a notification's click leaves for the panel to show a task (background/scheduled-show).
import type { Check } from './types';

export const SCHEDULED_SHOW = 'scheduledShow'; // storage.session: { taskId, at }

// A task run now (its Run now) → { ok } | { error }.
export const SCHEDULED_RUN = 'browser-agent:scheduled-run';
// A task's check tried from its form, as it would run → what it read, or why it could not.
export const SCHEDULED_TRY = 'browser-agent:scheduled-try';
// The user picks the element a check reads, on the tab open at that address → its text and where it is.
export const SCHEDULED_PICK = 'browser-agent:scheduled-pick';

export type ScheduledTryReply = { value: string | null; source: string; ms: number; path?: string } | { error: string };
export type ScheduledPickReply = { text: string; path: string; element: string } | { cancelled: true } | { error: string };

export type ScheduledMessage =
  | { type: typeof SCHEDULED_RUN; taskId: string }
  | { type: typeof SCHEDULED_TRY; check: Check }
  | { type: typeof SCHEDULED_PICK; url: string };
export interface ScheduledReplies {
  [SCHEDULED_RUN]: { ok: true } | { error: string };
  [SCHEDULED_TRY]: ScheduledTryReply;
  [SCHEDULED_PICK]: ScheduledPickReply;
}
