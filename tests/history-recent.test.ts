import { describe, expect, it } from 'vitest';
import { dayName, isYesterday, recentDay, startOfDay } from '../src/history/recent';

// The sessions an empty chat lists: today's, else those of the last day with any.
const at = (day: number, hour: number, month = 11, year = 2026) => new Date(year, month, day, hour, 30).getTime();
const now = at(30, 17);
const ids = (list: { id: string; updatedAt: number }[]) => recentDay(list, now)?.sessions.map((c) => c.id);

describe('the sessions of the day', () => {
  it("are today's, the latest first, by when they were last touched", () => {
    expect(ids([{ id: 'early', updatedAt: at(30, 0) }, { id: 'yesterday', updatedAt: at(29, 23) }, { id: 'late', updatedAt: at(30, 16) }])).toEqual(['late', 'early']);
  });
  it('with none today, are those of the last day that has any, however long ago', () => {
    const list = [{ id: 'old', updatedAt: at(20, 9) }, { id: 'a', updatedAt: at(25, 9) }, { id: 'b', updatedAt: at(25, 18) }];
    expect(ids(list)).toEqual(['b', 'a']);
    expect(recentDay(list, now)!.day).toBe(startOfDay(at(25, 9)));
  });
  it('one dated after today counts as today, beside the rest of today', () => {
    expect(ids([{ id: 'ahead', updatedAt: at(31, 9) }, { id: 'today', updatedAt: at(30, 9) }, { id: 'before', updatedAt: at(29, 9) }])).toEqual(['ahead', 'today']);
  });
  it('none saved: none', () => expect(recentDay([], now)).toBeUndefined());
});

it('names the day', () => {
  const name = (time: number, from = now) => dayName(startOfDay(time), from);
  expect(name(at(30, 1))).toBe('Today');
  expect(name(at(29, 1))).toBe('Yesterday · Tuesday 29 December');
  expect(name(at(25, 1))).toBe('Friday 25 December');
  expect(name(at(31, 1), at(1, 9, 0, 2027))).toBe('Yesterday · Thursday 31 December 2026');
  expect(isYesterday(startOfDay(at(28, 1)), now)).toBe(false);
});
