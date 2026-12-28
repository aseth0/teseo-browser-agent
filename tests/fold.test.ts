// A long conversation's older turns, folded in the chat (ui/chat/fold): which turn it draws from, what
// the mark says of the ones before, and that only what is drawn changes.
import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/core/types';
import { fakeBrowser, fakeStorage } from './fakes/browser';

vi.mock('wxt/browser', () => ({ browser: fakeBrowser(fakeStorage()) }));

const { FOLD_DEFAULT, FOLD_STEP, foldDates, foldedOf, foldTurnsOf, moreFrom, shownFrom, turnKey, turnOf } = await import('../src/ui/chat/fold');
const { turnsOf } = await import('../src/ui/chat/turns');
const { sameKey } = await import('../src/ui/keys');

const at = (day: number) => new Date(2026, 2, day, 12).getTime();
const user = (n: number, more: Partial<Message> = {}): Message => ({ role: 'user', parts: [{ type: 'text', text: `question ${n}` }], ...more });
const answer = (n: number, more: Partial<Message> = {}): Message => ({ role: 'assistant', parts: [{ type: 'text', text: `answer ${n}` }], ...more });
const conversation = (turns: number, change: (n: number) => { user?: Partial<Message>; answer?: Partial<Message> } = () => ({})): Message[] =>
  Array.from({ length: turns }, (_, n) => [user(n, change(n).user), answer(n, change(n).answer)]).flat();

describe('the turns drawn', () => {
  it('are the last ones the setting says, every one when it says none or they are fewer', () => {
    const turns = turnsOf(conversation(40));
    expect(shownFrom(turns, 30)).toBe(10);
    expect(shownFrom(turns, 60)).toBe(0);
    expect(shownFrom(turns, 0)).toBe(0);
    expect(foldTurnsOf(undefined)).toBe(FOLD_DEFAULT);
    expect(foldTurnsOf({ foldTurns: 0 })).toBe(0);
    expect(foldTurnsOf({ foldTurns: -3 })).toBe(FOLD_DEFAULT);
  });

  it('start further up once opened to a turn, and stay there as the conversation grows', () => {
    const history = conversation(40);
    const turns = turnsOf(history);
    const opened = turnKey(turns[4]!);
    expect(shownFrom(turns, 30, opened)).toBe(4);
    expect(shownFrom(turnsOf([...history, user(40), answer(40)]), 30, opened)).toBe(4);
    expect(shownFrom(turns, 30, 'all')).toBe(0);
    expect(moreFrom(25)).toBe(25 - FOLD_STEP);
    expect(moreFrom(7)).toBe(0);
  });

  it('go back to the last ones when the turn opened to is gone, and slide while nothing was opened', () => {
    const history = conversation(40);
    const opened = turnKey(turnsOf(history)[4]!);
    expect(shownFrom(turnsOf(history.slice(20)), 30, opened)).toBe(0); // 30 turns left: all drawn
    expect(shownFrom(turnsOf([...history, user(40)]), 30)).toBe(11);
  });

  it('never fold a turn that was opened to further down than the setting already draws', () => {
    const turns = turnsOf(conversation(40));
    expect(shownFrom(turns, 30, turnKey(turns[35]!))).toBe(10);
  });
});

describe('the turn a message is in', () => {
  it('is found by the message, by a piece of it and by a copy under its key', () => {
    const history = conversation(5);
    const turns = turnsOf(history);
    expect(turnOf(turns, history[6]!)).toBe(3);
    expect(turnOf(turns, turns[2]!.answer!)).toBe(2); // the answer as shown: a piece of its message
    expect(turnOf(turns, sameKey(history[2]!, { ...history[2]!, chapter: 'Here' }))).toBe(1);
    expect(turnOf(turns, user(99))).toBe(-1);
  });
});

describe('what is behind the mark', () => {
  it('counts the turns, the days they span and the chapters started in them', () => {
    const history = conversation(40, (n) => ({
      user: { phases: [{ id: 'p', kind: 'start', label: 'Start', at: at(1 + Math.floor(n / 4)) }], ...(n === 2 && { chapter: 'Setup' }) },
      answer: n === 6 ? { chapter: 'Prices' } : {},
    }));
    const turns = turnsOf(history);
    expect(foldedOf(turns, 0)).toBeUndefined();
    expect(foldedOf(turns, 10)).toEqual({ turns: 10, since: at(1), until: at(3), chapters: 2, chapter: { title: 'Prices', at: 6 } });
    expect(foldedOf(turns, 5)).toMatchObject({ turns: 5, chapters: 1, chapter: { title: 'Setup', at: 2 } });
    expect(foldedOf(turnsOf(conversation(40)), 10)).toEqual({ turns: 10, since: undefined, until: undefined, chapters: 0, chapter: undefined });
  });

  it('says its days short, with the year when it is not this one', () => {
    const now = at(20);
    expect(foldDates(at(12), at(12), now)).toBe('12 Mar');
    expect(foldDates(at(12), at(19), now)).toBe('12–19 Mar');
    expect(foldDates(new Date(2026, 1, 27, 12).getTime(), at(3), now)).toBe('27 Feb – 3 Mar');
    expect(foldDates(at(12), at(19), new Date(2027, 0, 5).getTime())).toBe('12–19 Mar 2026');
    expect(foldDates(new Date(2025, 11, 30, 12).getTime(), at(3), now)).toBe('30 Dec 2025 – 3 Mar');
    expect(foldDates(undefined, at(3), now)).toBe('');
  });
});
