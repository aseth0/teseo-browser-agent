// @vitest-environment jsdom
// The Agents Panel's page running a room's board (entrypoints/manager/useRoomTasks): a task the
// board took back or changed as it was given is given again once it waits, not held for ever.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';
import type { Board } from '../src/rooms/board';
import type { Row, RowsAction } from '../src/manager/rows';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
let refuse = 1; // the board refuses that many rows made (taken back or changed meanwhile)
vi.mock('../src/rooms/board', async (original) => {
  const real = await original<typeof import('../src/rooms/board')>();
  return {
    ...real,
    loadBoard: vi.fn(async () => board),
    changeBoard: vi.fn(async (_id: string, change: (b: Board) => { board: Board; result: unknown }) => {
      const { result } = change(board);
      if (typeof result === 'boolean' && refuse > 0) {
        refuse--;
        return false;
      }
      return result;
    }),
  };
});
const board: Board = {
  rounds: [{ n: 1, userMessage: 'Plan it', at: 0 }],
  events: [],
  tasks: [{ n: 1, round: 1, agentId: 'a', agentName: 'A', title: 'T', brief: { task: 'T' }, state: 'pending', replies: 0, comments: [], reassigned: 0, createdAt: 0, updatedAt: 0 }],
};
const { useRoomTasks } = await import('../src/entrypoints/manager/useRoomTasks');
const { tidyRoom } = await import('../src/rooms/store');

describe('useRoomTasks', () => {
  it('starts a task again once the board refused to give it', async () => {
    const room = tidyRoom({ id: 'r1', name: 'Trip', members: ['a'] });
    const dispatch = vi.fn<(a: RowsAction) => void>();
    const stop = vi.fn();
    const moderator: Row = { key: 'room:r1', tabId: 1, roomId: 'r1' };
    const Probe = ({ rows }: { rows: Row[] }) => (useRoomTasks(rows, { r1: board }, [room], [], dispatch, 3, stop), null);
    const root = createRoot(document.createElement('div'));
    const added = () => dispatch.mock.calls.filter(([a]) => a.type === 'add').length;
    await act(async () => root.render(createElement(Probe, { rows: [moderator] })));
    await act(async () => undefined);
    expect(added()).toBe(0); // refused: no row made
    await act(async () => root.render(createElement(Probe, { rows: [{ ...moderator }] })));
    await act(async () => undefined);
    await vi.waitFor(() => expect(added()).toBe(1));
    expect(dispatch.mock.calls.find(([a]) => a.type === 'add')![0]).toMatchObject({ row: { agentId: 'a', roomId: 'r1', task: 1, pending: [{ shown: 'T' }] } });
    act(() => root.unmount());
  });
});
