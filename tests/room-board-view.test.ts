// The board as a room's moderator reads it (rooms/board-view): bounded at any size, the round now always whole,
// what was left out said; a task read whole, an answer too long cut with where to read on.
import { describe, expect, it } from 'vitest';
import { BOARD_MAX, TASK_MAX, boardSummary, boardTasks, taskNumbers } from '../src/rooms/board-view';
import type { Board, RoomTask } from '../src/rooms/board';

const task = (n: number, round: number, more: Partial<RoomTask> = {}): RoomTask => ({
  n, round, agentId: 'a', agentName: n % 2 ? 'Research' : 'Writer', title: `Task ${n} with a title of some length`, brief: { task: 'T' }, state: 'done',
  answer: `Answer ${n}: ${'lorem ipsum dolor sit amet '.repeat(400)}`, comments: [{ id: `c${n}`, by: 'a', byName: 'Research', text: 'x'.repeat(2000), at: 0, mentions: [], seenBy: [] }],
  replies: 0, reassigned: 0, createdAt: 0, updatedAt: 0, ...more,
});
// Forty rounds of four tasks, each answer about 11,000 characters; the last one at work.
const big: Board = {
  rounds: Array.from({ length: 40 }, (_, i) => ({ n: i + 1, userMessage: `Message ${i + 1}`, at: i })),
  events: [],
  tasks: Array.from({ length: 160 }, (_, i) => task(i + 1, Math.floor(i / 4) + 1, i === 159 ? { state: 'working', answer: undefined } : {})),
};

describe('boardSummary', () => {
  it('stays under its limit at any size, and always holds every task of the round now, newest first', () => {
    const s = boardSummary(big);
    expect(s.length).toBeLessThanOrEqual(BOARD_MAX);
    expect(s.startsWith('Round 40, now. The user wrote: Message 40\n- #160 · Writer · working')).toBe(true);
    for (const n of [157, 158, 159, 160]) expect(s).toContain(`- #${n} ·`);
    expect(s.indexOf('#160')).toBeLessThan(s.indexOf('#157'));
    expect(s).toContain('- #159 · Research · done · Task 159 with a title of some length\n  1 comments\n  answer (10812 characters): Answer 159: lorem ipsum');
    expect(s).toContain('Earlier rounds, newest first:\nRound 39:\n- #156 ·');
    // What did not fit is said, and how to read it; never a silent cut.
    expect(s).toMatch(/Round\(s\) 1–\d+: \d+ tasks left out to fit\./);
    expect(s.endsWith('Read tasks whole (answer and comments) with room__board and number, as "#6" or "#5, #6".')).toBe(true);
  });

  it('a round now of many tasks with long answers: each task still listed, its excerpt shorter, its length said', () => {
    const wide: Board = { rounds: [{ n: 1, userMessage: 'Go', at: 0 }], events: [], tasks: Array.from({ length: 30 }, (_, i) => task(i + 1, 1)) };
    const s = boardSummary(wide);
    expect(s.length).toBeLessThanOrEqual(BOARD_MAX);
    for (let n = 1; n <= 30; n++) expect(s).toContain(`- #${n} ·`);
    expect(s).toMatch(/answer \(1081\d characters\): Answer/);
  });

  it('a round now so big its lines alone pass the limit: the newest that fit, the rest said', () => {
    const huge: Board = { rounds: [{ n: 1, userMessage: 'Go', at: 0 }], events: [], tasks: Array.from({ length: 300 }, (_, i) => task(i + 1, 1)) };
    const s = boardSummary(huge);
    expect(s.length).toBeLessThanOrEqual(BOARD_MAX);
    expect(s).toContain('- #300 ·');
    expect(s).toMatch(/\d+ more tasks of this round \(#1–#\d+\) left out to fit: read them by number\./);
  });

  it('an empty board says so', () => {
    expect(boardSummary({ rounds: [], events: [], tasks: [] })).toBe('The board has no task yet.');
  });
});

describe('boardTasks', () => {
  it('a task whole, its comments too; its answer cut at the limit, with its length and where to read on', () => {
    const { text, missing } = boardTasks(big, [3]);
    expect(missing).toEqual([]);
    expect(text.length).toBeLessThanOrEqual(TASK_MAX + 400);
    expect(text).toMatch(/^- #3 · Research · done · Task 3/);
    expect(text).toContain('Answer (10810 characters):');
    const at = Number(/answer cut at character (\d+) of 10810: room__board with number "#3" and from \1 reads on/.exec(text)?.[1]);
    expect(at).toBeGreaterThan(4000);
    const on = boardTasks(big, [3], at).text;
    expect(on).toContain(`Answer (10810 characters, from character ${at}):`);
    expect(on).not.toContain('answer cut at'); // the rest fits
  });

  it('a short one whole, unknown numbers said', () => {
    const small: Board = { rounds: [], events: [], tasks: [task(1, 1, { answer: 'Two venues.' })] };
    const read = boardTasks(small, [1, 9]);
    expect(read.text).toContain('Answer (11 characters):');
    expect(read.text).not.toContain('cut');
    expect(read.missing).toEqual([9]);
  });
});

describe('taskNumbers', () => {
  it('reads #5, 5, "5, 6 and #7" or a list', () => {
    expect(taskNumbers('#5')).toEqual([5]);
    expect(taskNumbers(5)).toEqual([5]);
    expect(taskNumbers('5, 6 and #7')).toEqual([5, 6, 7]);
    expect(taskNumbers(['#5', 6])).toEqual([5, 6]);
    expect(taskNumbers('')).toBeUndefined();
    expect(taskNumbers(undefined)).toBeUndefined();
  });
});
