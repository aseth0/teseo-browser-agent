// The sessions an empty chat lists (sidepanel/RecentSessions): the saved conversations last touched today; none
// yet, those of the last day that has any.
import type { ConversationMeta } from './store';

export const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);

export interface RecentDay<T> {
  day: number; // its start
  sessions: T[]; // latest first
}

// None: nothing saved. One dated after today (the clock was changed) counts as today's.
export function recentDay<T extends Pick<ConversationMeta, 'updatedAt'>>(list: readonly T[], now: number): RecentDay<T> | undefined {
  const today = startOfDay(now);
  const dayOf = (c: T) => Math.min(startOfDay(c.updatedAt), today);
  const sorted = list.toSorted((a, b) => b.updatedAt - a.updatedAt);
  if (!sorted[0]) return undefined;
  const day = dayOf(sorted[0]);
  return { day, sessions: sorted.filter((c) => dayOf(c) === day) };
}

// "Today", "Yesterday · Tuesday 29 December", "Friday 25 December" (with its year, when another).
export function dayName(day: number, now: number): string {
  const today = new Date(startOfDay(now));
  if (day === today.getTime()) return 'Today';
  const d = new Date(day);
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-US', o);
  const date = [part({ weekday: 'long' }), d.getDate(), part({ month: 'long' }), d.getFullYear() !== today.getFullYear() && d.getFullYear()].filter(Boolean).join(' ');
  return isYesterday(day, now) ? `Yesterday · ${date}` : date;
}

export function isYesterday(day: number, now: number): boolean {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() - 1); // not 24 hours before: the clocks may have changed
  return day === d.getTime();
}
