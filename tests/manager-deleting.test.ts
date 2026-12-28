import { describe, expect, it } from 'vitest';
import { canDelete, conversationOfRow, deleteQuestion, roomPartOf, settleDeletes } from '../src/manager/deleting';
import { EMPTY_BOARD } from '../src/rooms/board';
import { tidyRoom } from '../src/rooms/store';
import type { Session } from '../src/manager/sessions';
import { canMoveToProject } from '../src/manager/sessions';
import type { Row } from '../src/manager/rows';
import type { ManagerStatus } from '../src/manager/protocol';

// Deleting a session from the Agents Panel: only a saved one, not one open in another chat; one open here
// is deleted once its row has gone, with the conversation its chat shows by then.
const session = (more: Partial<Session> = {}): Session => ({
  id: 'c', conversationId: 'c', conversation: { id: 'c', title: 'T', createdAt: 0, updatedAt: 0, turns: 1 }, title: 'T', state: 'saved', pinned: false, at: 0, children: [], watches: [], scripts: [], ...more,
});
const status = (change: Partial<ManagerStatus>): ManagerStatus => ({ state: 'idle', said: true, conversationId: 'c', title: 'T', step: 0, maxSteps: 15, agentName: 'Browser', model: 'm', given: 0, ...change });
const row = (key: string, more: Partial<Row> = {}): Row => ({ key, tabId: 1, ...more });

describe('canDelete', () => {
  it('deletes a saved session, pinned or not, and one open here', () => {
    expect(canDelete(session())).toEqual({ ok: true });
    expect(canDelete(session({ pinned: true }))).toEqual({ ok: true });
    expect(canDelete(session({ held: 'manager', row: row('r'), state: 'working' }))).toEqual({ ok: true });
  });

  it('not one never saved, nor one open in another chat', () => {
    expect(canDelete(session({ conversation: undefined, conversationId: undefined })).ok).toBe(false);
    expect(canDelete(session({ held: 'chat' }))).toEqual({ ok: false, why: 'Open in another chat now: close it there to delete it' });
    expect(canDelete(session({ held: 'floating' })).ok).toBe(false);
  });
});

describe('roomPartOf', () => {
  const room = tidyRoom({ id: 'r1', name: 'Trip', conversationId: 'mod' });
  const of = (id: string, more: Partial<Session> = {}) => session({ id, conversationId: id, conversation: { id, title: 'T', createdAt: 0, updatedAt: 0, turns: 1, projectId: 'r1' }, ...more });
  const board = { ...EMPTY_BOARD, tasks: [{ n: 1, round: 1, agentId: 'a', agentName: 'a', title: 'T', brief: { task: 'T' }, state: 'done' as const, conversationId: 'task1', replies: 0, comments: [], reassigned: 0, createdAt: 0, updatedAt: 0 }] };

  it("the room's conversation now, and a task's session on its board: each deleted, saying what it does to the room", () => {
    expect(roomPartOf(of('mod'), [room], {})).toEqual({ room, moderator: true });
    expect(roomPartOf(of('x', { row: row('room:r1', { roomId: 'r1', stopped: true }) }), [room], {})).toEqual({ room, moderator: true });
    expect(roomPartOf(of('task1'), [room], { r1: board })).toEqual({ room, task: 1 });
    expect(roomPartOf(of('y', { row: row('k', { roomId: 'r1', task: 2, stopped: true }) }), [room], {})).toEqual({ room, task: 2 });
    // Deleted, never kept: the trash works on them.
    expect(canDelete(of('mod'))).toEqual({ ok: true });
    expect(deleteQuestion(of('mod'), { room, moderator: true })).toBe("Delete this conversation? The room starts over: its board is emptied, its agents at work are stopped, and its tasks' sessions are deleted too.");
    expect(deleteQuestion(of('task1', { state: 'working' }), { room, task: 1 })).toBe('Stop this agent and delete its session? What it answered stays in the room; asked again, it starts anew.');
    expect(deleteQuestion(of('task1'), { room, task: 1 })).toBe('Delete this session? What it answered stays in the room; asked again, it starts anew.');
  });

  it('none for its earlier conversations, nor for sessions of no room', () => {
    expect(roomPartOf(of('old'), [room], { r1: board })).toBeUndefined();
    expect(roomPartOf(of('task1'), [room], { r1: EMPTY_BOARD })).toBeUndefined();
    expect(roomPartOf(session(), [room], {})).toBeUndefined();
    expect(roomPartOf(of('mod'), [], {})).toBeUndefined(); // its room deleted
  });
});

describe('deleteQuestion', () => {
  it('says a working one is stopped, and a pinned one is pinned', () => {
    expect(deleteQuestion(session())).toBe('Delete this session?');
    expect(deleteQuestion(session({ pinned: true }))).toBe('Delete this pinned session?');
    expect(deleteQuestion(session({ state: 'waiting' }))).toBe('Stop this agent and delete its session?');
  });
});

describe('settleDeletes', () => {
  it('deletes once the row has gone, with the conversation its chat showed last', () => {
    const pending = new Map([['r1', 'c1'], ['r2', 'c2']]);
    const first = settleDeletes(pending, [row('r1', { status: status({ conversationId: 'c1b' }) }), row('r3')]);
    expect(first.due).toEqual(['c2']);
    expect([...first.pending]).toEqual([['r1', 'c1b']]);
    expect(settleDeletes(first.pending, [row('r3')])).toEqual({ due: ['c1b'], pending: new Map() });
  });

  it('keeps the one it went on with while its chat has said nothing', () => {
    expect(conversationOfRow(row('r', { conversationId: 'old', status: status({ said: false, conversationId: 'new' }) }))).toBe('old');
    expect(conversationOfRow(row('r'))).toBeUndefined();
  });
});

describe('canMoveToProject', () => {
  it("not a room's session (its row's, or its conversation's): moved, its runs would lose the room", () => {
    const rooms = new Set(['r1']);
    expect(canMoveToProject(session(), 2, rooms)).toBe(true);
    expect(canMoveToProject(session(), 0, rooms)).toBe(false);
    expect(canMoveToProject(session({ row: row('room:r1', { roomId: 'r1' }) }), 2, rooms)).toBe(false);
    expect(canMoveToProject(session({ row: row('k', { roomId: 'r1', task: 1 }) }), 2, rooms)).toBe(false);
    expect(canMoveToProject(session({ conversation: { id: 'c', title: 'T', createdAt: 0, updatedAt: 0, turns: 1, projectId: 'r1' } }), 2, rooms)).toBe(false);
    expect(canMoveToProject(session({ conversation: { id: 'c', title: 'T', createdAt: 0, updatedAt: 0, turns: 1, projectId: 'p1' } }), 2, rooms)).toBe(true);
  });
});
