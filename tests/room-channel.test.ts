import { describe, expect, it } from 'vitest';
import type { Message, TurnPhase } from '../src/core/types';
import { withRowStates } from '../src/manager/room-tasks';
import { EMPTY_BOARD, USER, boardOf, type Board, type RoomTask } from '../src/rooms/board';
import { channelOf, messagesOf, threadOf } from '../src/rooms/channel';
import { lastTurn, stepsIn } from '../src/rooms/steps';

const phase = (at: number): TurnPhase => ({ id: `p${at}`, kind: 'start', label: 'Start', at });
const user = (text: string, at?: number, from?: 'panel'): Message => ({ role: 'user', parts: [{ type: 'text', text, ...(from && { from }) }], ...(at !== undefined && { phases: [phase(at)] }) });
const says = (text: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text }] });
const assigns = (id: string, agent: string, task: string): Message => ({ role: 'assistant', parts: [{ type: 'tool_call', id, name: 'room__assign', args: { agent, task } }] });
const result = (id: string, content: string, isError = false): Message => ({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content, ...(isError && { isError }) }] });
const task = (n: number, over: Partial<RoomTask> = {}): RoomTask => ({ n, round: 1, agentId: 'reader', agentName: 'reader', title: `Task ${n}`, brief: { task: `Task ${n}` }, state: 'done', replies: 0, comments: [], reassigned: 0, createdAt: 10, updatedAt: 90, ...over });
const board = (over: Partial<Board>): Board => ({ ...EMPTY_BOARD, ...over });
const line = (b: Board, m: Message[], startedAt?: number, working?: boolean) => channelOf(b, m, startedAt, working).map((p) => `${p.name}: ${p.event ?? ''}${p.text}${p.tasks?.length ? ` [${p.tasks.join()}]` : ''}`);

describe('a room as a channel', () => {
  it('puts what the agents answered between what the moderator said, by its time, without the notices', () => {
    const messages = [user('Plan it.', 10), says('On it.'), user('reader finished #1', 50, 'panel'), says('Next.'), user('All settled.', 100, 'panel'), says('Here it is.')];
    const b = board({ tasks: [task(1, { answer: 'Found.', answeredAt: 40 }), task(2, { agentId: 'writer', agentName: 'writer', answer: 'Written.', answeredAt: 90 })] });
    expect(line(b, messages)).toEqual(['You: Plan it.', 'Moderator: On it.', 'reader: Found.', 'Moderator: Next.', 'writer: Written.', 'Moderator: Here it is.']);
  });

  it('a message says the tasks the moderator gave for it, not what it wrote, and leaves out a call that failed or still runs', () => {
    const messages = [user('Plan it.', 10), assigns('a', 'reader', 'Task 1'), result('a', 'Gave "#1 Task 1" to reader.'), assigns('b', 'reader', 'Task 2'), result('b', 'Gave "#2 Task 2" to reader.'), assigns('c', 'nobody', 'x'), result('c', 'No agent #1', true), assigns('d', 'reader', 'Task 2'), says('I gave both.')];
    expect(line(board({ tasks: [task(1, { state: 'working' }), task(2, { state: 'working' })] }), messages)).toEqual(['You: Plan it. [1,2]']);
  });

  it('a message keeps who would answer it, and what was given for it later: woken by a decline, or handed over', () => {
    const asked: Message = { role: 'user', parts: [{ type: 'text', text: 'Hi', votes: { yes: ['reader'], no: [] } }], phases: [phase(10)] };
    const messages = [asked, assigns('a', 'reader', 'Task 1'), result('a', 'Gave "#1 Task 1" to reader.'), user('reader declined', 20, 'panel'), assigns('b', 'writer', 'Task 2'), result('b', 'Gave "#2 Task 2" to writer.'), user('Hi', 50), assigns('c', 'reader', 'Task 4'), result('c', 'Gave "#4 Task 4" to reader.')];
    // Written twice in a row it is one round: what was handed over goes by its time.
    const b = board({ tasks: [task(1), task(2), task(3, { by: 'writer', createdAt: 30 }), task(4), task(5, { by: 'reader', createdAt: 70 })] });
    const [first, second] = channelOf(b, messages);
    expect(first).toMatchObject({ tasks: [1, 2, 3], votes: { yes: ['reader'], no: [] }, turn: { from: 0, to: 6 } });
    expect(second).toMatchObject({ tasks: [4, 5], turn: { from: 6, to: 9 } });
    expect(second!.votes).toBeUndefined();
  });

  it('a message that names an agent shows from the board, by its time', () => {
    const b = board({ rounds: [{ n: 1, userMessage: 'Plan it.', at: 11 }, { n: 2, userMessage: '@reader and the dates?', at: 50, direct: true }], tasks: [task(1, { answer: 'Found.', answeredAt: 40 }), task(2, { round: 2, answer: 'In May.', answeredAt: 60 })] });
    expect(line(b, [user('Plan it.', 10), says('No one fits.')])).toEqual(['You: Plan it.', 'Moderator: No one fits.', 'reader: Found.', 'You: @reader and the dates? [2]', 'reader: In May.']);
  });

  it('what the moderator writes waits for its turn to end: it may still pick someone', () => {
    const m = [user('Plan it.', 10), says('Let me see.')];
    expect(line(board({}), m, undefined, true)).toEqual(['You: Plan it.']);
    expect(line(board({}), m)).toEqual(['You: Plan it.', 'Moderator: Let me see.']);
  });

  it('a turn still going has the time its chat says', () => {
    const b = board({ tasks: [task(1, { answer: 'Found.', answeredAt: 40 })] });
    expect(line(b, [user('One', 10), says('Yes.'), user('Two')], 60)).toEqual(['You: One', 'Moderator: Yes.', 'reader: Found.', 'You: Two']);
  });

  it('shows why an agent goes no further, and not what it said as it declined', () => {
    const b = board({ tasks: [task(1, { state: 'declined', answer: 'I declined it.', reason: 'Not mine' })], events: [{ id: 'e', kind: 'declined', n: 1, at: 30, by: 'reader', text: 'Not mine' }, { id: 'f', kind: 'finished', n: 1, at: 40, by: 'reader' }] });
    expect(line(b, [])).toEqual(['reader: declinedNot mine']);
  });

  it('an agent taken up again answers in the thread, its first answer still in the channel', () => {
    const was = board({ tasks: [task(1, { state: 'working', row: 'r', answer: 'First.', answeredAt: 20, comments: [{ id: 'c', by: USER, byName: 'The user', text: 'Add the dates.', at: 30, mentions: [], seenBy: ['reader'] }] })] });
    const b = withRowStates(was, { update: [{ n: 1, row: 'r', state: 'done', answer: 'Second.' }], gone: [] }, 50);
    expect(b.tasks[0]).toMatchObject({ answer: 'Second.', answeredAt: 50, earlier: [{ by: 'reader', text: 'First.', at: 20 }] });
    expect(line(b, [])).toEqual(['reader: First.']);
    expect(threadOf(b.tasks[0]!).map((p) => `${p.name}: ${p.text}`)).toEqual(['You: Add the dates.', 'reader: Second.']);
    expect(boardOf(JSON.parse(JSON.stringify(b))).tasks[0]!.earlier).toEqual(b.tasks[0]!.earlier); // kept as stored
  });

  it('what is said as a task is declined is no answer, then or once it is done', () => {
    const declined = withRowStates(board({ tasks: [task(1, { state: 'declined', row: 'r' })] }), { update: [{ n: 1, row: 'r', state: 'done', answer: 'I declined.' }], gone: [] }, 20);
    expect(declined.tasks[0]).toMatchObject({ state: 'declined', answer: 'I declined.' });
    const woken = { ...declined, tasks: [{ ...declined.tasks[0]!, state: 'working' as const }] };
    expect(line(withRowStates(woken, { update: [{ n: 1, row: 'r', state: 'done', answer: 'Done after all.' }], gone: [] }, 40), [])).toEqual(['reader: Done after all.']);
  });

  it('a board of an earlier build says its answers at the time it last changed', () => {
    expect(channelOf(board({ tasks: [task(1, { answer: 'Old.' })] }), [])).toMatchObject([{ text: 'Old.', at: 90 }]);
  });

  it('what an agent did for a task is of its turns alone, in the one session it has', () => {
    const m = [user('one', 12), says('A'), user('comment', 30), says('B'), user('two', 42), says('C'), user('three'), says('D')];
    const texts = (t: RoomTask) => messagesOf(t, m).flatMap((x) => x.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])));
    expect(texts(task(1, { begunAt: 11, answer: 'B', answeredAt: 31, earlier: [{ by: 'reader', byName: 'reader', text: 'A', at: 20 }] }))).toEqual(['one', 'A']);
    expect(texts(task(2, { begunAt: 41, answer: 'C', answeredAt: 50 }))).toEqual(['two', 'C']);
    expect(texts(task(3, { begunAt: 60, state: 'working' }))).toEqual(['three', 'D']);
    expect(messagesOf(task(4), m)).toBe(m); // of an earlier build
  });

  it('what it did for a later answer is the turn that ended with it, not what it did for another task between', () => {
    const m = [user('one', 12), says('A'), user('two', 22), says('C'), user('comment', 32), says('B')];
    const t = task(1, { begunAt: 11, answer: 'B', answeredAt: 40, earlier: [{ by: 'reader', byName: 'reader', text: 'A', at: 20 }] });
    const texts = (n?: number) => messagesOf(t, m, n).flatMap((x) => x.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])));
    expect(texts(0)).toEqual(['one', 'A']);
    expect(texts(1)).toEqual(['comment', 'B']);
    expect(channelOf(board({ tasks: [t] }), [])[0]).toMatchObject({ text: 'A', answer: 0 });
    expect(threadOf(t)[0]).toMatchObject({ text: 'B', answer: 1 });
  });

  it('its steps are its thoughts and tools in the order they came, with what it thinks now', () => {
    const m: Message[] = [user('one', 12), { role: 'assistant', parts: [{ type: 'reasoning', text: ' First. ' }, { type: 'text', text: 'On it.' }, { type: 'tool_call', id: 'c', name: 'page__read', args: {} }] }, result('c', 'Read.')];
    const steps = stepsIn(m, [{ kind: 'reasoning', text: 'Then.' }, { kind: 'text', text: 'So' }]);
    expect(steps.map((s) => (s.kind === 'thought' ? s.text : `${s.call.name}: ${s.result?.content}`))).toEqual(['First.', 'page__read: Read.', 'Then.']);
    expect(lastTurn([...m, user('two', 30), says('B')])).toHaveLength(2);
  });
});
