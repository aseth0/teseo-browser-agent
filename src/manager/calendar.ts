// The Agents Panel's calendar of sessions (entrypoints/manager/Calendar): its days in the user's local
// time, a session on the day it started, a day's sessions in the order they started, and what a month,
// a week or a day shows. Days are counted in calendar days (never 24 hours), so a day that is 23 or 25
// hours long, as when the clocks change, is still one day. Pure.
import type { Session } from './sessions';

export type CalendarView = 'month' | 'week' | 'day';
export const CALENDAR_VIEWS: readonly CalendarView[] = ['month', 'week', 'day'];

// A day in the month shows this many sessions; the rest unfold on "+N more".
export const DAY_SHOWN = 4;
// A day of the week, and the day view, show this many sessions, as chosen in the calendar's bar; the rest
// unfold on "Show N more".
export const DAY_LIMITS = [10, 15, 20] as const;
export type DayLimit = (typeof DAY_LIMITS)[number];
export const isDayLimit = (n: unknown): n is DayLimit => (DAY_LIMITS as readonly unknown[]).includes(n);
// The week starts on Monday (0: Sunday).
export const WEEK_STARTS_ON = 1;

// A day's key, in local time: 2026-12-19.
export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// The local midnight a key names.
export function dayOfKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y!, m! - 1, d);
}

export const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const sameDay = (a: Date, b: Date): boolean => dayKey(a) === dayKey(b);

// The first day of the week `d` is in.
export const startOfWeek = (d: Date, weekStartsOn = WEEK_STARTS_ON): Date => addDays(d, -((d.getDay() - weekStartsOn + 7) % 7));

// The seven days of the week `d` is in.
export const weekDays = (d: Date, weekStartsOn = WEEK_STARTS_ON): Date[] => {
  const first = startOfWeek(d, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
};

// The month `d` is in, as whole weeks: from the week of its first day to that of its last (4 to 6 weeks),
// the days of the months around it included.
export function monthWeeks(d: Date, weekStartsOn = WEEK_STARTS_ON): Date[][] {
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const weeks: Date[][] = [];
  for (let start = startOfWeek(first, weekStartsOn); start <= last; start = addDays(start, 7)) weeks.push(weekDays(start, weekStartsOn));
  return weeks;
}

// The day shown after a step back (-1) or on (1) in that view: a month moves to its first day, so that
// 31 January on is 1 March's month never; a week by 7 days, a day by one.
export function step(view: CalendarView, d: Date, by: number): Date {
  if (view === 'month') return new Date(d.getFullYear(), d.getMonth() + by, 1);
  return addDays(d, view === 'week' ? 7 * by : by);
}

// Whether the view, on day `d`, shows today.
export function showsToday(view: CalendarView, d: Date, now: Date, weekStartsOn = WEEK_STARTS_ON): boolean {
  if (view === 'day') return sameDay(d, now);
  if (view === 'week') return sameDay(startOfWeek(d, weekStartsOn), startOfWeek(now, weekStartsOn));
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

// When a session started: its saved conversation's start, else (a row not saved yet) when it was last touched.
export const startOf = (s: Pick<Session, 'conversation' | 'at'>): number => s.conversation?.createdAt ?? s.at;

// Every session once, those an agent started under another too.
const everyOne = (sessions: Session[]): Session[] => sessions.flatMap((s) => [s, ...everyOne(s.children)]);

// The sessions by the day they started, each day's in the order they started.
export function byDay(sessions: Session[]): Map<string, Session[]> {
  const days = new Map<string, Session[]>();
  for (const s of everyOne(sessions).sort((a, b) => startOf(a) - startOf(b))) {
    const key = dayKey(new Date(startOf(s)));
    const list = days.get(key);
    if (list) list.push(s);
    else days.set(key, [s]);
  }
  return days;
}

// What a day of the month shows: its first `limit` sessions, and how many more unfold.
export function dayShown<T>(list: readonly T[], limit = DAY_SHOWN): { shown: T[]; more: number } {
  return { shown: list.slice(0, limit), more: Math.max(0, list.length - limit) };
}

export const isCalendarView = (v: unknown): v is CalendarView => typeof v === 'string' && (CALENDAR_VIEWS as readonly string[]).includes(v);
