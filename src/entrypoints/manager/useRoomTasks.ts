// The boards of the rooms whose moderator is open in this page (rooms/board), read as they change, and what
// this page does for them (manager/room-tasks): each agent works in a row of its own under the moderator's, made
// with the first it is asked and gone on with after (its saved conversation, when its row is gone); the board is
// told how each task goes; an answer that names another agent starts that one; a decline wakes the moderator.
import { useEffect, useRef, useState, type Dispatch } from 'react';
import { browser } from 'wxt/browser';
import type { AgentProfile } from '../../agents/profiles';
import { bestEffort } from '../../core/errors';
import { heldConversations } from '../../history/held';
import { listConversations } from '../../history/store';
import { withUnmet } from '../../rooms/after';
import { askText, withHandOvers } from '../../rooms/ask';
import { changeBoard, isAtWork, loadBoard, onBoardChanged, withEvent, type Board } from '../../rooms/board';
import { MODERATOR_NAME, roomAgents } from '../../rooms/moderator';
import type { Room } from '../../rooms/store';
import { conversationOfAgent, dueWake, hungRows, roomSync, seatOf, withBegun, withRowStates, withWoken, type Activity, type Beginning } from '../../manager/room-tasks';
import { giveToRow } from '../../manager/panel-send';
import type { PanelMessage } from '../../manager/protocol';
import type { Row, RowsAction } from '../../manager/rows';
import { useStableCallback } from '../../ui/useStableCallback';
import { RESUME_CHECKS } from './usePanelRequests';

export const moderatorKey = (roomId: string) => `room:${roomId}`;
const HANG_CHECK_MS = 15_000; // how often the rows at work are looked at for one that took no step for long
const taskKey = (roomId: string, n: number) => `${roomId.slice(0, 4)}-${n}-${crypto.randomUUID().slice(0, 4)}`;

// The boards of the rooms open here, by room id.
export function useBoards(rows: Row[]): Record<string, Board> {
  const open = [...new Set(rows.filter((r) => r.roomId && r.task === undefined && !r.stopped).map((r) => r.roomId!))].sort().join(',');
  const [boards, setBoards] = useState<Record<string, Board>>({});
  useEffect(() => {
    const ids = open ? open.split(',') : [];
    let current = true;
    // Reads may end out of order: only the latest asked is kept, never an older one after it.
    const asked = new Map<string, number>();
    const read = (id: string) => {
      const n = (asked.get(id) ?? 0) + 1;
      asked.set(id, n);
      void bestEffort(loadBoard(id), 'room-board').then((b) => {
        if (current && b && asked.get(id) === n) setBoards((all) => ({ ...all, [id]: b }));
      });
    };
    ids.forEach(read);
    const offs = ids.map((id) => onBoardChanged(id, () => read(id)));
    return () => {
      current = false;
      offs.forEach((off) => off());
    };
  }, [open]);
  return boards;
}

// What this page is giving an agent (manager/room-tasks Beginning), and when the board was told (0: not yet).
type Started = Beginning & { at: number };

export function useRoomTasks(rows: Row[], boards: Record<string, Board>, rooms: Room[], agents: readonly AgentProfile[], dispatch: Dispatch<RowsAction>, max: number, stop: (key: string) => void): void {
  const beginning = useRef(new Map<string, Started>()); // by room#task
  const stopping = useRef(new Set<string>());
  const given = useRef(new Set<string>()); // the events given the moderators, until the board says so
  const activity = useRef(new Map<string, Activity>());
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  });

  // Task n given to its agent: in the row it has, else in a new one going on with its conversation, else anew. The
  // board is told first: false when it was stopped or changed meanwhile, and nothing is given.
  const begin = useStableCallback(async (room: Room, n: number, entry: Started): Promise<boolean> => {
    const board = await loadBoard(room.id);
    const t = board.tasks.find((x) => x.n === n);
    if (!t) return false;
    const members = roomAgents(room, agents);
    const wake = t.wake ?? [];
    // Taken up again: the comments; in a session that knows nothing of the task, the task before them.
    const messages = (goesOn: boolean, url?: string): PanelMessage[] => (wake.length && goesOn ? wake : [askText(board, t, room, members, goesOn, url), ...wake]);
    const claim = async (row: string) => {
      entry.row = row;
      const at = Date.now();
      const ok = await changeBoard(room.id, (b) => {
        const next = withBegun(b, n, t.agentId, row, wake.length, at);
        return { board: next ?? b, result: !!next };
      });
      return ok ? at : 0;
    };
    const seat = seatOf(latest.current, room.id, t.agentId);
    if (seat) {
      const at = await claim(seat.key);
      if (!at) return false;
      const now = latest.current.find((r) => r.key === seat.key);
      let went = !!now;
      let live = !!now && !now.stopped;
      for (const m of now ? messages(true, t.url) : []) {
        // One the user stopped in its own chat goes on too: it was asked again. A stopped row is resumed once.
        if (live) dispatch({ type: 'give', key: seat.key, message: m });
        else live = went = !('stopped' in (await giveToRow(now!, m, () => latest.current, dispatch, RESUME_CHECKS)));
        if (!went) break;
      }
      if (went) {
        entry.at = at;
        return true;
      }
      dispatch({ type: 'remove', key: seat.key }); // its conversation cannot be gone on with
    }
    const [saved, held] = await Promise.all([listConversations(), heldConversations()]);
    const conversationId = conversationOfAgent(board, t.agentId, (id) => saved.some((c) => c.id === id) && !held.has(id));
    const key = taskKey(room.id, n);
    if (seat) {
      // Told already that it is at work, in a row that is gone: in this one now.
      entry.row = key;
      entry.at = Date.now();
      await changeBoard(room.id, (b) => ({ board: { ...b, tasks: b.tasks.map((x) => (x.n === n && x.row === seat.key ? { ...x, row: key, updatedAt: entry.at } : x)) }, result: undefined }));
    } else {
      const at = await claim(key);
      if (!at) return false;
      entry.at = at;
    }
    // At its address, else with no page: its agent opens a tab of its own when it needs one.
    const tab = t.url ? await browser.tabs.create({ url: t.url, active: false }) : undefined;
    if (tab && tab.id === undefined) throw new Error('The browser gave the new tab no id');
    const parent = moderatorKey(room.id);
    dispatch({ type: 'add', row: { key, ...(tab?.id !== undefined && { tabId: tab.id }), agentId: t.agentId, agentName: t.agentName, title: t.title, parent, parentName: MODERATOR_NAME, projectId: room.id, roomId: room.id, task: n, ...(conversationId && { conversationId }), pending: messages(!!conversationId) } });
    return true;
  });

  useEffect(() => {
    // What was given is let go once the board and the rows say so: what its row says is of that task from then on.
    for (const [id, x] of beginning.current) {
      const t = boards[id.split('#')[0]!]?.tasks.find((o) => o.n === x.n);
      if (x.at && (!t || (t.updatedAt >= x.at && (!isAtWork(t) || rows.some((r) => r.key === x.row))))) beginning.current.delete(id);
    }
    for (const room of rooms) {
      const board = boards[room.id];
      if (!board) continue;
      const sync = roomSync(board, rows, room.id, max, [...beginning.current].flatMap(([id, x]) => (id.startsWith(`${room.id}#`) ? [x] : [])));
      for (const key of sync.stop) {
        if (stopping.current.has(key)) continue;
        stopping.current.add(key);
        stop(key);
      }
      // How each goes; an answer that names other agents of the room starts them.
      if (sync.update.length || sync.gone.length)
        void bestEffort(changeBoard(room.id, (b) => ({ board: withHandOvers(b, withRowStates(b, sync), roomAgents(room, agents), room.limits.handovers), result: undefined })), 'room-board');
      if (sync.unmet.length) void bestEffort(changeBoard(room.id, (b) => ({ board: withUnmet(b, sync.unmet), result: undefined })), 'room-board');
      const due = dueWake(board, rows.find((r) => r.key === moderatorKey(room.id)), given.current);
      if (due) {
        due.ids.forEach((id) => given.current.add(id));
        dispatch({ type: 'give', key: moderatorKey(room.id), message: due.message });
        changeBoard(room.id, (b) => ({ board: withWoken(b, due.ids), result: undefined })).catch((e: unknown) => {
          console.error('[room-board]', e);
          due.ids.forEach((id) => given.current.delete(id));
        });
      }
      for (const t of sync.begin) {
        const id = `${room.id}#${t.n}`;
        const entry: Started = { n: t.n, agentId: t.agentId, at: 0 };
        beginning.current.set(id, entry);
        const drop = () => void (beginning.current.get(id) === entry && beginning.current.delete(id));
        begin(room, t.n, entry).then((made) => void (made || drop()), (e: unknown) => {
          console.error('[room-task]', e);
          drop();
        });
      }
    }
    // Rows gone: none to stop any more.
    for (const key of stopping.current) if (!latest.current.some((r) => r.key === key)) stopping.current.delete(key);
  }, [rows, boards, rooms, agents, max, stop, begin, dispatch]);

  // An agent at work that took no step for the room's minutes: the channel says so, once per stall.
  const checkHung = useStableCallback(() => {
    const now = Date.now();
    for (const room of rooms) {
      const board = boards[room.id];
      if (!board) continue;
      for (const row of hungRows(latest.current.filter((r) => r.roomId === room.id), activity.current, now, room.limits.hangMinutes * 60_000)) {
        const t = board.tasks.find((x) => x.row === row.key && isAtWork(x));
        if (t) void bestEffort(changeBoard(room.id, (b) => ({ board: withEvent(b, { kind: 'hung', n: t.n, by: t.agentName, text: String(room.limits.hangMinutes) }), result: undefined })), 'room-board');
      }
    }
  });
  useEffect(() => {
    const t = setInterval(checkHung, HANG_CHECK_MS);
    return () => clearInterval(t);
  }, [checkHung]);
}
