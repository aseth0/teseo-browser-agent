import { describe, expect, it } from 'vitest';
import type { Session, SessionState } from '../src/manager/sessions';
import { DONE_FOR_MS, DONE_KEPT, doneToClose } from '../src/manager/tidy';

// Which done sessions leave the sidebar's Current list by themselves.
const NOW = 100 * DONE_FOR_MS;
const MINUTE = 60_000;
const session = (id: string, at: number, state: SessionState = 'done', more: Partial<Session> = {}): Session =>
  ({ id, title: id, state, pinned: false, at, children: [], watches: [], scripts: [], row: { key: id }, conversation: { id: `c-${id}` } as Session['conversation'], ...more });
const never = () => undefined;

describe('the done sessions that leave Current', () => {
  it('closes one not touched for two hours, and keeps one touched since', () => {
    const list = [session('old', NOW - DONE_FOR_MS - MINUTE), session('fresh', NOW - DONE_FOR_MS + MINUTE)];
    expect(doneToClose(list, never, NOW)).toEqual(['old']);
  });

  it('keeps the latest ten, whatever their number', () => {
    const list = Array.from({ length: DONE_KEPT + 3 }, (_, i) => session(`s${i}`, NOW - i * MINUTE));
    expect(doneToClose(list, never, NOW)).toEqual(['s10', 's11', 's12']);
  });

  it('counts from when it was last shown in the page, not only from its last message', () => {
    const list = [session('opened', NOW - 10 * DONE_FOR_MS)];
    expect(doneToClose(list, () => NOW - MINUTE, NOW)).toEqual([]);
    expect(doneToClose(list, () => NOW - DONE_FOR_MS - MINUTE, NOW)).toEqual(['opened']);
  });

  it('never closes the one shown, one that needs you or works, a room\'s, one not saved or one being closed', () => {
    const old = NOW - 3 * DONE_FOR_MS;
    const list = [
      session('shown', old),
      session('waiting', old, 'waiting'),
      session('failed', old, 'failed'),
      session('working', old, 'working'),
      session('watching', old, 'watching'),
      session('new', old, 'new'),
      session('room', old, 'done', { row: { key: 'room', roomId: 'r1' } }),
      session('unsaved', old, 'done', { conversation: undefined }),
      session('closing', old, 'done', { row: { key: 'closing', removing: true } }),
      session('saved', old, 'saved', { row: undefined }),
      session('stopped', old, 'stopped'),
    ];
    expect(doneToClose(list, never, NOW, 'shown')).toEqual(['stopped']);
  });

  it('closes those its agent started with it, and waits while one of them is not done or is the one shown', () => {
    const old = NOW - 3 * DONE_FOR_MS;
    const parent = (kid: Session) => session('parent', old, 'done', { children: [kid] });
    expect(doneToClose([parent(session('kid', old))], never, NOW)).toEqual(['kid', 'parent']);
    expect(doneToClose([parent(session('kid', old, 'working'))], never, NOW)).toEqual([]);
    expect(doneToClose([parent(session('kid', old))], never, NOW, 'kid')).toEqual([]);
  });

  it('never closes an unread one, nor one whose agent has an unread one, however old or many', () => {
    const unread = { unread: { failed: false } };
    const old = NOW - 9 * DONE_FOR_MS;
    const many = Array.from({ length: DONE_KEPT + 3 }, (_, i) => session(`s${i}`, old - i, 'done', unread));
    expect(doneToClose([...many, session('parent', old, 'done', { children: [session('kid', old, 'done', unread)] })], never, NOW)).toEqual([]);
  });

  it('does not count the unread ones among the latest ten: they push none out', () => {
    const list = [...Array.from({ length: DONE_KEPT }, (_, i) => session(`u${i}`, NOW - i, 'done', { unread: { failed: false } })), session('read', NOW - MINUTE)];
    expect(doneToClose(list, never, NOW)).toEqual([]);
  });
});
