// A room's task that goes after others (rooms/after): given with `after`, held until they end, started with their
// answers; and the chips that say it under the user's message (rooms/chips).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';
import type { AgentProfile } from '../src/agents/profiles';
import type { Tool } from '../src/core/types';
import type { Row } from '../src/manager/rows';
import type { Board, RoomTask } from '../src/rooms/board';

const storage = fakeStorage();
vi.mock('../src/storage/secret-db', () => fakeSecretDb());
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { tidyRoom } = await import('../src/rooms/store');
const { EMPTY_BOARD, boardOf, changeBoard, loadBoard, withEvent } = await import('../src/rooms/board');
const { roomToolsFor } = await import('../src/rooms/tools');
const { askText, withHandOvers } = await import('../src/rooms/ask');
const { withUnmet } = await import('../src/rooms/after');
const { chipsOf } = await import('../src/rooms/chips');
const { roomSync } = await import('../src/manager/room-tasks');

beforeEach(() => storage.reset());

const agent = (name: string): AgentProfile => ({ id: name.toLowerCase(), enabled: true, name, description: '', instructions: '', tools: [], skills: [], templates: [], sites: {}, canAsk: false, canBeAsked: true });
const agents = ['Scout', 'Budget', 'Auditor'].map(agent);
const room = tidyRoom({ id: 'r1', name: 'Team offsite', members: agents.map((a) => a.id) });
const tools = (userMessage?: string) => Object.fromEntries(roomToolsFor({ room, agents, userMessage }).map((t) => [t.name, t])) as Record<string, Tool>;
const assign = async (args: object, woken = false) => {
  const r = await tools(woken ? undefined : 'What does it cost?')['room.assign']!.run(args, {} as never);
  return r.type === 'text' ? r.text : '';
};
const task = (n: number, name: string, more: Partial<RoomTask> = {}): RoomTask => ({ n, round: 1, agentId: name.toLowerCase(), agentName: name, title: `T${n}`, brief: { task: `T${n}` }, state: 'pending', comments: [], reassigned: 0, replies: 0, createdAt: n, updatedAt: n, ...more });
const done = (answer: string, answeredAt = 10): Partial<RoomTask> => ({ state: 'done', answer, answeredAt });
const board = (...tasks: RoomTask[]): Board => ({ ...EMPTY_BOARD, rounds: [{ n: 1, userMessage: 'What does it cost?', at: 0 }], tasks });
const checked = (first: Partial<RoomTask>, second: Partial<RoomTask>) => board(task(1, 'Scout', first), task(2, 'Budget', second), task(3, 'Auditor', { after: [1, 2] }));
const starts = (b: Board, rows: Row[] = []) => roomSync(b, rows, 'r1', 5).begin.map((t) => t.n);
const moderator = (more: object = {}): Row => ({ key: 'room:r1', roomId: 'r1', handed: 1, status: { state: 'idle', given: 1, said: true, conversationId: 'm', title: '', step: 0, maxSteps: 9, agentName: 'Moderator', model: 'm', ...more } }) as Row;

describe('a task that goes after others', () => {
  it('is given with their names, once they have theirs for this message', async () => {
    expect(await assign({ agent: 'Auditor', task: 'Check it', after: ['Scout'] })).toBe('Scout has no task for this message: give it one first, then this one.');
    expect(await loadBoard('r1')).toEqual(EMPTY_BOARD); // nothing written
    await assign({ agent: 'Scout', task: 'The lodge' });
    await assign({ agent: 'Budget', task: 'The train', after: [] });
    expect(await assign({ agent: 'Auditor', task: 'Check it', after: ['Scout', 'Budget'] })).toBe('Gave "#3 Check it" to Auditor. It starts after Scout, Budget, and answers in the channel.');
    expect((await loadBoard('r1')).tasks.map((t) => t.after)).toEqual([undefined, undefined, [1, 2]]); // kept as stored
    expect(await assign({ agent: 'Auditor', task: 'x', after: ['Auditor'] })).toBe('Auditor cannot go after itself.');
    expect(await assign({ agent: 'Auditor', task: 'x', after: ['Nobody'] })).toContain('Scout, Budget, Auditor');
    expect(boardOf({ tasks: [{ ...task(1, 'Scout'), after: 'x' }] }).tasks[0]!.after).toBeUndefined();
  });

  it('waits for all of them, one blocked too, and starts by itself once they have ended', () => {
    expect(starts(checked({}, {}))).toEqual([1, 2]);
    expect(starts(checked(done('96'), { state: 'working', row: 'k' }))).toEqual([]);
    expect(starts(checked(done('96'), { state: 'blocked' }))).toEqual([]);
    expect(starts(checked(done('96'), done('21')))).toEqual([3]);
    expect(starts(checked(done('96'), { state: 'failed' }))).toEqual([3]); // with what there is
  });

  it('with no answer of any of them it is not started, and the channel says so', () => {
    const b = checked({ state: 'failed' }, { state: 'stopped' });
    const sync = roomSync(b, [], 'r1', 5);
    expect([sync.begin, sync.unmet]).toEqual([[], [3]]);
    const next = withUnmet(b, sync.unmet, 20);
    expect(next.tasks[2]).toMatchObject({ state: 'stopped' });
    expect(next.events).toMatchObject([{ kind: 'unmet', n: 3, by: 'Auditor' }]);
    expect(withUnmet(next, sync.unmet)).toBe(next); // once
    expect(boardOf(JSON.parse(JSON.stringify(next))).events).toHaveLength(1);
  });

  it('one that declined is waited for while the moderator may replace it; the one it picks takes its place', async () => {
    const declined = withEvent(checked(done('96'), { state: 'declined' }), { kind: 'declined', n: 2, by: 'Budget' });
    expect(starts(declined, [moderator()])).toEqual([]); // not told yet
    const told = { ...declined, events: declined.events.map((e) => ({ ...e, told: true })) };
    expect(starts(told, [moderator({ state: 'working' })])).toEqual([]);
    expect(starts(told, [moderator()])).toEqual([3]); // it picked nobody
    await changeBoard('r1', () => ({ board: told, result: undefined }));
    await assign({ agent: 'Scout', task: 'The train too' }, true);
    const now = await loadBoard('r1');
    expect(now.tasks[2]!.after).toEqual([1, 4]);
    expect(starts(now, [moderator()])).toEqual([4]);
  });

  it('is told whom it waited for, how one that did not answer ended, and every answer whatever the channel holds', () => {
    const long = Array.from({ length: 6 }, (_, i) => task(10 + i, 'Budget', { round: 2, ...done('x'.repeat(1400), 100 + i) }));
    const b = checked(done('The lodge is 96.'), { state: 'failed' });
    const t = b.tasks[2]!;
    const said = askText({ ...b, tasks: [...b.tasks, ...long] }, t, room, agents, false).text;
    expect(said).toContain('The moderator wrote to you: T3\n\nYou start after Scout, Budget (failed): what they answered is in the channel below.');
    expect(said).toContain('The lodge is 96.');
    expect(said).not.toContain('Budget (failed) (failed)');
    // In the session it has, begun on something else after they answered: there all the same.
    const busy = { ...b, tasks: [...b.tasks, task(4, 'Auditor', { ...done('Else.', 60), begunAt: 50 })] };
    expect(askText(busy, t, room, agents, true).text).toContain('The lodge is 96.');
  });

  it('named by one it waits for, it is not asked twice', () => {
    const was = checked({ state: 'working', row: 'k' }, {});
    const now = checked({ ...done('96. @Auditor check it, @Budget add the train.'), row: 'k' }, {});
    expect(withHandOvers(was, now, agents, 6).tasks.map((t) => t.agentName)).toEqual(['Scout', 'Budget', 'Auditor', 'Budget']);
  });
});

describe('the chips under a message', () => {
  const chips = (b: Board, votes?: { yes: string[]; no: string[] }, deciding = false) =>
    chipsOf(b, b.tasks, votes, deciding).map((c) => `${c.then ? '→ ' : ''}${c.name} ${c.state}${c.after.length ? ` after ${c.after.join('+')}` : ''}`);

  it('say who would answer, then how each goes; those that go after others, after them', () => {
    const votes = { yes: ['Auditor', 'Scout', 'Budget', 'Guide'], no: ['Writer'] };
    expect(chips(board(), votes, true)).toEqual(['Auditor yes', 'Scout yes', 'Budget yes', 'Guide yes', 'Writer no']);
    expect(chips(checked({ state: 'working', row: 'k' }, done('21')), votes)).toEqual(['Scout working', 'Budget done', '→ Auditor pending after Scout+Budget', 'Guide spare', 'Writer no']);
  });

  it('one asked again for the same message, or that said no and was picked, has one chip: how it goes now', () => {
    const b = checked(done('96'), done('21'));
    const again = { ...b, tasks: [b.tasks[0]!, b.tasks[1]!, { ...b.tasks[2]!, ...done('@Budget twice') }, task(4, 'Budget', { by: 'auditor', state: 'working', row: 'k' })] };
    expect(chips(again, { yes: ['Scout'], no: ['Budget', 'Auditor'] })).toEqual(['Scout done', 'Budget working', '→ Auditor done']);
  });
});
