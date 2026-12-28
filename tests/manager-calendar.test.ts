import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, byDay, dayKey, dayOfKey, dayShown, isCalendarView, isDayLimit, monthWeeks, showsToday, startOf, startOfWeek, step, weekDays } from '../src/manager/calendar';
import type { Session } from '../src/manager/sessions';
import type { ConversationMeta } from '../src/history/store';

// The Agents Panel's calendar: days in local time (here a zone whose clocks change), weeks from Monday,
// a session on the day it started.
const TZ = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'Europe/Madrid';
});
afterAll(() => {
  process.env.TZ = TZ;
});

const keys = (days: Date[]) => days.map(dayKey);
const session = (id: string, createdAt: number | undefined, more: Partial<Session> = {}): Session => ({
  id, title: id, state: 'saved', pinned: false, at: createdAt ?? 0, children: [], watches: [], scripts: [],
  ...(createdAt !== undefined && { conversation: { id, title: id, createdAt, updatedAt: createdAt + 5 * 86_400_000, turns: 1 } satisfies ConversationMeta }),
  ...more,
});

describe('days', () => {
  it('keys a day in local time, and back', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(dayOfKey('2026-01-05').getTime()).toBe(new Date(2026, 0, 5).getTime());
  });

  it('counts calendar days across the clocks changing', () => {
    // Spring: 29 March 2026 has 23 hours; autumn: 25 October has 25.
    expect(new Date(2026, 2, 30).getTime() - new Date(2026, 2, 29).getTime()).toBe(23 * 3_600_000);
    expect(new Date(2026, 9, 26).getTime() - new Date(2026, 9, 25).getTime()).toBe(25 * 3_600_000);
    expect(dayKey(addDays(new Date(2026, 2, 28, 0, 30), 1))).toBe('2026-03-29');
    expect(dayKey(addDays(new Date(2026, 2, 29), 1))).toBe('2026-03-30');
    expect(dayKey(addDays(new Date(2026, 9, 25), 1))).toBe('2026-10-26');
    expect(addDays(new Date(2026, 9, 25), 1).getHours()).toBe(0);
    expect(keys(weekDays(new Date(2026, 9, 25)))).toEqual(['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25']);
  });

  it('starts a week on Monday, or Sunday', () => {
    expect(dayKey(startOfWeek(new Date(2026, 11, 20)))).toBe('2026-12-14'); // a Sunday: the week before's end
    expect(dayKey(startOfWeek(new Date(2026, 11, 21)))).toBe('2026-12-21');
    expect(dayKey(startOfWeek(new Date(2026, 11, 20), 0))).toBe('2026-12-20');
  });
});

describe('monthWeeks', () => {
  it('covers the month in whole weeks, with the days of the months around it', () => {
    const dec = monthWeeks(new Date(2026, 11, 19));
    expect(dec).toHaveLength(5);
    expect(dayKey(dec[0]![0]!)).toBe('2026-11-30');
    expect(dayKey(dec.at(-1)!.at(-1)!)).toBe('2027-01-03'); // across the year
    expect(dec.every((w) => w.length === 7)).toBe(true);
  });

  it('has four weeks for a February that fits, six for a month that spreads', () => {
    expect(monthWeeks(new Date(2027, 1, 10))).toHaveLength(4); // 1 Feb 2027 is a Monday
    expect(monthWeeks(new Date(2026, 7, 1))).toHaveLength(6); // August 2026: Saturday 1 to Monday 31
  });

  it('keeps one day per cell in a month whose clocks change', () => {
    const days = monthWeeks(new Date(2026, 9, 1)).flat();
    expect(new Set(keys(days)).size).toBe(days.length);
    expect(keys(days)).toContain('2026-10-25');
  });
});

describe('step and showsToday', () => {
  it('moves a month to its first day, a week by seven days, a day by one', () => {
    expect(dayKey(step('month', new Date(2027, 0, 31), 1))).toBe('2027-02-01');
    expect(dayKey(step('month', new Date(2026, 11, 19), 1))).toBe('2027-01-01');
    expect(dayKey(step('month', new Date(2026, 0, 15), -1))).toBe('2025-12-01');
    expect(dayKey(step('week', new Date(2026, 11, 29), 1))).toBe('2027-01-05');
    expect(dayKey(step('day', new Date(2026, 2, 29), -1))).toBe('2026-03-28');
  });

  it('knows whether the view shows today', () => {
    const now = new Date(2026, 11, 19, 16);
    expect(showsToday('month', new Date(2026, 11, 1), now)).toBe(true);
    expect(showsToday('month', new Date(2025, 11, 19), now)).toBe(false);
    expect(showsToday('week', new Date(2026, 11, 14), now)).toBe(true);
    expect(showsToday('week', new Date(2026, 11, 21), now)).toBe(false);
    expect(showsToday('day', new Date(2026, 11, 19, 1), now)).toBe(true);
    expect(showsToday('day', new Date(2026, 11, 18), now)).toBe(false);
  });
});

describe('byDay', () => {
  it('puts a session on the day it started, in local time, in the order they started', () => {
    const late = new Date(2026, 9, 25, 23, 30).getTime(); // the 25-hour day's last half hour
    const early = new Date(2026, 9, 25, 0, 10).getTime();
    const next = new Date(2026, 9, 26, 0, 5).getTime();
    const days = byDay([session('late', late), session('next', next), session('early', early)]);
    expect([...days].map(([k, l]) => [k, l.map((s) => s.id)])).toEqual([['2026-10-25', ['early', 'late']], ['2026-10-26', ['next']]]);
  });

  it('uses its start, not when it was last touched; one not saved yet is now', () => {
    expect(startOf(session('saved', 1000))).toBe(1000);
    expect(startOf(session('row', undefined, { at: 5000 }))).toBe(5000);
  });

  it('lists the sessions an agent started under another, and leaves days with none out', () => {
    const day = new Date(2026, 11, 1, 9).getTime();
    const kid = session('kid', day + 60_000);
    const days = byDay([session('boss', day, { children: [kid] }), session('later', new Date(2026, 11, 3, 9).getTime())]);
    expect(days.get('2026-12-01')?.map((s) => s.id)).toEqual(['boss', 'kid']);
    expect(days.has('2026-12-02')).toBe(false);
  });
});

describe('dayShown', () => {
  it('shows four and counts the rest', () => {
    expect(dayShown([1, 2, 3])).toEqual({ shown: [1, 2, 3], more: 0 });
    expect(dayShown([1, 2, 3, 4])).toEqual({ shown: [1, 2, 3, 4], more: 0 });
    expect(dayShown([1, 2, 3, 4, 5, 6, 7])).toEqual({ shown: [1, 2, 3, 4], more: 3 });
    expect(dayShown([])).toEqual({ shown: [], more: 0 });
  });

  it('shows up to a limit given, as the week and the day do, and knows the limits to choose', () => {
    const many = Array.from({ length: 12 }, (_, i) => i);
    expect(dayShown(many, 10)).toEqual({ shown: many.slice(0, 10), more: 2 });
    expect(dayShown(many, many.length).more).toBe(0);
    expect([10, 15, 20, 25, 0, '10'].map(isDayLimit)).toEqual([true, true, true, false, false, false]);
  });

  it('knows the views', () => {
    expect(['month', 'week', 'day', 'year', undefined].map(isCalendarView)).toEqual([true, true, true, false, false]);
  });
});
