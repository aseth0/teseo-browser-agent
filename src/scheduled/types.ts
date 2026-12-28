// Scheduled tasks (the Agents Panel's Scheduled page): work that starts by itself, only while the browser is
// open. Each has three parts: when it runs (`When`), what it looks at with no model spent (`Check`), and what
// happens then (`Then`). With a check, what happens then only happens when its answer changes, or stops
// matching. The background runs them (background/scheduled); scheduled/store keeps them.
import type { CollectionItem } from '../storage/collection';

export const MIN_EVERY_MINUTES = 5;
export const START_DELAY_MS = 60_000; // "when the browser starts": after a short wait for the tabs to load
export const DEFAULT_PER_SITE_MINUTES = 30;

// Days of the week as Date.getDay() counts them: 0 Sunday … 6 Saturday.
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type EveryUnit = 'minutes' | 'hours' | 'days';

export type When =
  // When the browser starts: once per start; `days`: only on those days (none: every day).
  | { kind: 'start'; days?: Weekday[] }
  // At the times a cron line names (scheduled/cron), at most once every MIN_EVERY_MINUTES.
  | { kind: 'cron'; cron: string }
  // Once, at a date and time (local, YYYY-MM-DDTHH:MM); after that run the task turns itself off.
  | { kind: 'once'; at: string }
  // Older forms, still run; the form shows them as their cron line (scheduled/schedule's cronOf).
  // Every so often, from MIN_EVERY_MINUTES up; `window`: only between those times of the day (HH:MM, local).
  | { kind: 'every'; every: number; unit: EveryUnit; window?: { from: string; to: string } }
  // On one or several days of the week, at a time of the day (HH:MM, local).
  | { kind: 'weekly'; days: Weekday[]; at: string }
  // When a page opens on one of those sites (match patterns, as a page widget action's), at most once every
  // `perSiteMinutes` per site.
  | { kind: 'page'; where: string[]; perSiteMinutes: number };

// A text of a page, found as the agent finds an element (by its words, or a CSS selector: content/watch-text).
export interface PageCheck {
  kind: 'page';
  url?: string; // none: the page that opened (When 'page')
  find: string;
  css?: boolean;
  path?: string; // where it was when picked on the page
  tab: 'background' | 'open'; // opened in a background tab and closed after, or read from a tab already open
  expect?: string; // the answer should contain this: what happens then happens once it stops
}

// An HTTP answer: its status, or a part of its body (a JSON path `$.a.b`, else a regular expression: its first
// group, or what it matches; none: the whole body, cut).
export interface HttpCheck {
  kind: 'http';
  url: string;
  read: 'status' | 'body';
  part?: string;
  expect?: string;
}

export type Check = { kind: 'none' } | PageCheck | HttpCheck;

// What the agent may do unattended: as its site policies say (ask before acting: what it wants to do waits for
// the user), act without asking, or only read.
export type RunMode = 'ask' | 'auto' | 'read-only';

export type Then =
  // A notification and a line in its log. No model.
  | { kind: 'tell' }
  // An agent goes on in the task's session with the message ({before} and {after} filled in from the check).
  // `tools`: only those of its tools (none: all of them).
  | { kind: 'agent'; agentId?: string; projectId?: string; message: string; mode: RunMode; tools?: string[] }
  // One of the custom tools, with what changed: not built yet (a later delivery); a task saved with it does nothing.
  | { kind: 'tool'; tool: string; args?: Record<string, string> };

export interface ScheduledTask extends CollectionItem {
  name: string;
  icon?: string;
  when: When;
  check: Check;
  then: Then;
  createdAt: number;
  createdBy?: 'model'; // scheduled by an agent (scheduled.create), the user confirming it
}

// What started a run.
export type Trigger = 'start' | 'timer' | 'page' | 'missed' | 'now';

export type RunOutcome =
  | 'checking' // its check goes on
  | 'no-change' // checked: nothing changed
  | 'told' // a notification, and this line
  | 'working' // its agent works
  | 'waiting' // its agent waits for the user
  | 'done' // its agent ended
  | 'stopped' // its agent was stopped (or the browser closed while it worked)
  | 'failed';

// A line of a task's log.
export interface TaskRun {
  id: string;
  at: number;
  trigger: Trigger;
  outcome: RunOutcome;
  before?: string | null; // the check's answer before (null: none; not found)
  after?: string | null;
  site?: string; // the page that opened (When 'page')
  error?: string;
  checkMs?: number;
  agentMs?: number;
  answer?: string; // the agent's last answer, cut
  conversationId?: string; // the session its agent went on in
}

// What a task keeps between runs.
export interface TaskState {
  last?: string | null; // the check's last answer (null: not found)
  checked?: boolean; // checked at least once: a first answer is the baseline, not a change
  matched?: boolean; // with `expect`: whether the last answer matched
  nextAt?: number; // its next timed run
  whenKey?: string; // the When it was worked out for
  conversationId?: string; // its session (always the same one)
  runStarts?: number[]; // where each run's message is in that session's history
  sites?: Record<string, number>; // When 'page': when it last ran on each site
}
