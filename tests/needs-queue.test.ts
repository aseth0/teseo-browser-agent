// The queue of what needs you (manager/needs-queue): its order, which one is shown, and what happens as
// they come and go.
import { describe, expect, it } from 'vitest';
import { EMPTY_QUEUE, moved, needsQueue, placeOf, type Need } from '../src/manager/needs-queue';

const asks = (id: string, at: number): Need => ({ id, waits: true, at });
const ended = (id: string, at: number): Need => ({ id, waits: false, at });
const ids = (q: { order: Need[] }) => q.order.map((n) => n.id);
const start = (...needs: Need[]) => needsQueue(EMPTY_QUEUE, needs);

describe('the order', () => {
  it('puts what waits for an answer first, then what failed or is blocked, each oldest first', () => {
    const q = start(ended('failed', 1), asks('late', 9), ended('blocked', 0), asks('early', 3));
    expect(ids(q)).toEqual(['early', 'late', 'blocked', 'failed']);
    expect(q.shown).toBe('early');
  });
  it('keeps the place of those it had when their time changes, and puts a new one after those that wait', () => {
    const q = needsQueue(start(asks('a', 1), asks('b', 2), ended('f', 0)), [asks('new', 0), asks('a', 7), asks('b', 2), ended('f', 0)]);
    expect(ids(q)).toEqual(['a', 'b', 'new', 'f']);
  });
  it('puts one that left and asks again at the end of those that wait', () => {
    const left = needsQueue(start(asks('a', 1), asks('b', 2)), [asks('b', 2)]);
    expect(ids(needsQueue(left, [asks('a', 1), asks('b', 2)]))).toEqual(['b', 'a']);
  });
});

describe('the one shown', () => {
  it('stays when another arrives, even one that goes before it', () => {
    const q = needsQueue(start(ended('f', 1)), [ended('f', 1), asks('a', 2)]);
    expect(q.shown).toBe('f');
    expect(placeOf(q)).toEqual({ at: 2, of: 2 });
  });
  it('stays when it changes from waiting to failed', () => {
    const q = needsQueue(start(asks('a', 1), asks('b', 2)), [ended('a', 1), asks('b', 2)]);
    expect(ids(q)).toEqual(['b', 'a']);
    expect(q.shown).toBe('a');
  });
  it('gives way to the next once it goes, in the same place', () => {
    const q = needsQueue(moved(start(asks('a', 1), asks('b', 2), asks('c', 3)), 1), [asks('a', 1), asks('c', 3)]);
    expect(q.shown).toBe('c');
    expect(placeOf(q)).toEqual({ at: 2, of: 2 });
  });
  it('gives way to the next one left when several go at once', () => {
    expect(needsQueue(start(asks('a', 1), asks('b', 2), asks('c', 3)), [asks('c', 3)]).shown).toBe('c');
  });
  it('gives way to the one before when it was the last', () => {
    const q = needsQueue(moved(moved(start(asks('a', 1), asks('b', 2), asks('c', 3)), 1), 1), [asks('a', 1), asks('b', 2)]);
    expect(q.shown).toBe('b');
  });
  it('gives way to one that arrives as it goes, when that comes next', () => {
    expect(needsQueue(moved(start(asks('a', 1), asks('b', 2)), 1), [asks('a', 1), asks('new', 3)]).shown).toBe('new');
  });
  it('is none once the queue is empty, and the first again when one arrives', () => {
    const none = needsQueue(start(asks('a', 1)), []);
    expect(none.shown).toBeUndefined();
    expect(needsQueue(none, [asks('b', 1)]).shown).toBe('b');
  });
  it('stays when another one goes', () => {
    const q = needsQueue(moved(start(asks('a', 1), asks('b', 2)), 1), [asks('b', 2)]);
    expect(q.shown).toBe('b');
    expect(placeOf(q)).toEqual({ at: 1, of: 1 });
  });
});

it('is the same queue when nothing changed, so that a render settles', () => {
  const q = start(asks('a', 1), ended('f', 1));
  expect(needsQueue(q, [ended('f', 5), asks('a', 6)])).toBe(q);
  const none = needsQueue(EMPTY_QUEUE, []);
  expect(none).toBe(EMPTY_QUEUE);
});

describe('moving', () => {
  it('goes to the one before or after, and stops at the ends', () => {
    const q = start(asks('a', 1), asks('b', 2));
    expect(moved(q, 1).shown).toBe('b');
    expect(moved(moved(q, 1), 1).shown).toBe('b');
    expect(moved(moved(q, 1), -1).shown).toBe('a');
    expect(moved(q, -1)).toBe(q);
  });
});
