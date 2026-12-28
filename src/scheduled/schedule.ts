// When a scheduled task runs next, and how its parts read in the Panel: pure, in local time.
import { cronProblem, cronText, nextCron, parseCron } from './cron';
import { MIN_EVERY_MINUTES, type Check, type EveryUnit, type ScheduledTask, type Then, type Weekday, type When } from './types';

const MINUTE = 60_000;
const UNIT_MS: Record<EveryUnit, number> = { minutes: MINUTE, hours: 60 * MINUTE, days: 24 * 60 * MINUTE };
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WEEK_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

// A local date and time ("YYYY-MM-DDTHH:MM") as a time; undefined when it is not one (or not a real day).
export function onceAt(at: string | undefined): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(at?.trim() ?? '');
  if (!m) return undefined;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const t = new Date(y, mo - 1, d, h, mi);
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d && h < 24 && mi < 60 ? t.getTime() : undefined;
}
// A time as "YYYY-MM-DDTHH:MM", local.
export const localAt = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// "HH:MM" as minutes of the day; undefined when it is not a time.
export function minutesOf(time: string | undefined): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time?.trim() ?? '');
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : undefined;
}

export const everyMs = (w: Extract<When, { kind: 'every' }>) => Math.max(w.every, 0) * UNIT_MS[w.unit];

const minuteOfDay = (t: number) => {
  const d = new Date(t);
  return d.getHours() * 60 + d.getMinutes();
};
// That day (of `t`) at a minute of the day, `days` later.
const dayAt = (t: number, minutes: number, days = 0) => {
  const d = new Date(t);
  d.setDate(d.getDate() + days);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d.getTime();
};

// Whether a time of day is inside the window (from > to: across midnight; from = to: all day).
export function inWindow(window: { from: string; to: string } | undefined, t: number): boolean {
  const from = minutesOf(window?.from);
  const to = minutesOf(window?.to);
  if (from === undefined || to === undefined || from === to) return true;
  const m = minuteOfDay(t);
  return from < to ? m >= from && m < to : m >= from || m < to;
}

// The next timed run after `after`: for Every and On days at a time; none for the others (they run on an event).
export function nextRunAt(when: When, after: number): number | undefined {
  if (when.kind === 'once') {
    const t = onceAt(when.at);
    return t !== undefined && t > after ? t : undefined;
  }
  if (when.kind === 'cron') {
    const c = parseCron(when.cron);
    return 'error' in c || cronProblem(when.cron) ? undefined : nextCron(c, after);
  }
  if (when.kind === 'every') {
    const step = everyMs(when);
    if (step < MIN_EVERY_MINUTES * MINUTE) return undefined;
    const t = after + step;
    if (inWindow(when.window, t)) return t;
    // Outside the window: its next start.
    const from = minutesOf(when.window!.from)!;
    const today = dayAt(t, from);
    return today > t ? today : dayAt(t, from, 1);
  }
  if (when.kind === 'weekly') {
    const at = minutesOf(when.at);
    if (at === undefined || !when.days.length) return undefined;
    for (let d = 0; d <= 7; d++) {
      const t = dayAt(after, at, d);
      if (t > after && when.days.includes(new Date(t).getDay() as Weekday)) return t;
    }
  }
  return undefined;
}

// Whether a start of the browser runs it today.
export const startsToday = (when: When, now: number) => when.kind === 'start' && (!when.days?.length || when.days.includes(new Date(now).getDay() as Weekday));

export const daysText = (days: readonly Weekday[] | undefined) =>
  !days?.length || days.length === 7 ? 'Every day' : WEEK_ORDER.filter((d) => days.includes(d)).map((d) => DAY_NAMES[d]).join(', ');

const unitShort: Record<EveryUnit, string> = { minutes: 'min', hours: 'h', days: 'd' };
const sitesText = (where: string[]) => where.map((p) => p.replace(/^\*:\/\/|^https?:\/\//, '').replace(/\/\*$/, '')).join(', ');

// When it runs, in a few words (its row and its page).
export function whenText(when: When): string {
  switch (when.kind) {
    case 'start':
      return when.days?.length && when.days.length < 7 ? `${daysText(when.days)}, when the browser starts` : 'When the browser starts';
    case 'once':
      return onceAt(when.at) === undefined ? `Once, at ${when.at}` : `Once, on ${when.at.replace('T', ' at ')}`;
    case 'cron': {
      const c = parseCron(when.cron);
      return 'error' in c ? when.cron : cronText(c);
    }
    case 'every':
      return `Every ${when.every} ${unitShort[when.unit]}${when.window && minutesOf(when.window.from) !== minutesOf(when.window.to) ? `, ${when.window.from}–${when.window.to}` : ''}`;
    case 'weekly':
      return `${daysText(when.days)} at ${when.at}`;
    case 'page':
      return `When ${when.where.length ? sitesText(when.where) : 'a page'} opens`;
    default:
      return 'At a time this version does not know'; // a newer build's When: never run here
  }
}

// What it looks at: its chip, and a line.
export const checkChip = (check: Check) => (check.kind === 'page' ? 'page' : check.kind === 'http' ? 'HTTP' : '');
export function checkText(check: Check): string {
  if (check.kind === 'page') return `The text of “${check.find}”${check.url ? ` on ${check.url.replace(/^https?:\/\//, '')}` : ' on the page that opened'}${check.expect ? ` · expects “${check.expect}”` : ''}`;
  if (check.kind === 'http') return `GET ${check.url} · ${check.read === 'status' ? 'its status' : check.part ? `“${check.part}” of its body` : 'its body'}${check.expect ? ` · expects “${check.expect}”` : ''}`;
  return '';
}

// Whether a model is woken: always, only on a change, or never.
export function modelChip(task: Pick<ScheduledTask, 'check' | 'then'>): { label: string; model: boolean } {
  if (task.then.kind !== 'agent') return { label: 'no model', model: false };
  return { label: task.check.kind === 'none' ? 'agent' : '→ agent', model: true };
}

// What can be saved: why not, else none.
export function taskProblems(task: Pick<ScheduledTask, 'name' | 'when' | 'check' | 'then'>): string[] {
  const problems: string[] = [];
  if (!task.name.trim()) problems.push('Give it a name.');
  const { when, check, then } = task;
  if (when.kind === 'cron') {
    const problem = cronProblem(when.cron);
    if (problem) problems.push(problem);
  }
  if (when.kind === 'once' && onceAt(when.at) === undefined) problems.push('The date and time are YYYY-MM-DDTHH:MM, on a real day.');
  if (when.kind === 'every') {
    if (!(when.every > 0) || everyMs(when) < MIN_EVERY_MINUTES * MINUTE) problems.push(`Every… is ${MIN_EVERY_MINUTES} minutes at least.`);
    if (when.window && (minutesOf(when.window.from) === undefined || minutesOf(when.window.to) === undefined)) problems.push('The times of the window are HH:MM.');
  }
  if (when.kind === 'weekly') {
    if (!when.days.length) problems.push('Pick at least one day.');
    if (minutesOf(when.at) === undefined) problems.push('The time is HH:MM.');
  }
  if (when.kind === 'page') {
    if (!when.where.some((w) => w.trim())) problems.push('Name at least one site.');
    if (!(when.perSiteMinutes >= 1)) problems.push('At most once every… is 1 minute at least.');
  }
  if (check.kind === 'page') {
    if (!check.find.trim()) problems.push('Say what text of the page it looks at.');
    if (!check.url?.trim() && when.kind !== 'page') problems.push('Give the page its address.');
    if (check.url?.trim() && !/^https?:\/\//i.test(check.url.trim())) problems.push('The page’s address starts with http:// or https://.');
  }
  if (check.kind === 'http' && !/^https?:\/\//i.test(check.url.trim())) problems.push('The address starts with http:// or https://.');
  if (then.kind === 'agent' && !then.message.trim()) problems.push('Write the message the agent gets.');
  if (then.kind === 'tool') problems.push('Run a tool is not available yet.');
  return problems;
}

// "in 11 min", "in 5 h 48 min", "in 2 d"
export function untilText(ms: number): string {
  const min = Math.max(1, Math.round(ms / MINUTE));
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `in ${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
  return `in ${Math.round(h / 24)} d`;
}

// The message an agent is given: placeholders filled.
export const BEFORE = '{before}';
export const AFTER = '{after}';
export const usesValues = (then: Then) => then.kind === 'agent' && (then.message.includes(BEFORE) || then.message.includes(AFTER));

// A site as typed in When a page opens ("shop.example.com/*"), as a match pattern.
export function wherePattern(input: string): string {
  const t = input.trim();
  if (!t || t === '<all_urls>') return t;
  const withScheme = /^(\*|https?):\/\//i.test(t) ? t : `*://${t}`;
  return /^(\*|https?):\/\/[^/]+$/i.test(withScheme) ? `${withScheme}/*` : withScheme;
}

// An older timed When as a cron line, for the form (only Cron is offered now): Every N days, or N minutes that do
// not divide an hour, come as near as cron goes.
export function cronOf(when: When): string | undefined {
  if (when.kind === 'cron') return when.cron;
  if (when.kind === 'weekly') {
    const at = minutesOf(when.at) ?? 9 * 60;
    return `${at % 60} ${Math.floor(at / 60)} * * ${when.days.length && when.days.length < 7 ? [...when.days].sort().join(',') : '*'}`;
  }
  if (when.kind !== 'every') return undefined;
  const from = minutesOf(when.window?.from);
  const to = minutesOf(when.window?.to);
  const fh = from === undefined ? 0 : Math.floor(from / 60);
  const th = to === undefined ? 23 : Math.max(0, Math.ceil(to / 60) - 1);
  const hours = from === undefined || to === undefined || from === to ? '*' : fh <= th ? (fh === th ? `${fh}` : `${fh}-${th}`) : `${fh}-23,0-${th}`;
  const n = Math.max(1, Math.round(when.every));
  if (when.unit === 'minutes') return `${n >= 60 ? 0 : `*/${n}`} ${hours} * * *`;
  if (when.unit === 'hours') return hours === '*' ? `0 ${n >= 24 ? 0 : `*/${n}`} * * *` : `0 ${hours} * * *`;
  return `0 ${fh} ${n > 1 ? `*/${n}` : '*'} * *`;
}

// A once task's time already past at `now` (for a new date: one that has passed cannot be scheduled).
export const oncePast = (when: When, now: number) => when.kind === 'once' && (onceAt(when.at) ?? 0) <= now;
