// How each room of the Agents Panel is shown (its View menu): kept for it alone, apart from the room itself
// (rooms/store), under a key of its own, so that rooms and their boards stay as other builds read them.
// Nothing of it reaches the model. A room with none set is shown as `default` says (the user's own default
// for new rooms, else DEFAULT_VIEW).
import { browser } from 'wxt/browser';
import { isObject } from '../core/util';
import { storageGet } from '../storage/area';
import { serialized } from '../storage/serial';
import { watchKey } from '../storage/watch';

export type RoomOpens = 'channel' | 'panel' | 'conversation' | 'board' | 'both';
const OPENS: readonly RoomOpens[] = ['channel', 'panel', 'conversation', 'board', 'both'];
export type BoardColumn = 'todo' | 'working' | 'done' | 'ended';
export const BOARD_COLUMNS: readonly BoardColumn[] = ['todo', 'working', 'done', 'ended'];

export interface RoomViewPrefs {
  shows: RoomOpens; // what shows when the room is opened
  columns: BoardColumn[]; // the board's columns shown, in their order
  compact: boolean; // a task's card in one line
  fold: boolean; // the tasks of earlier messages fold away once settled
  sidebar: boolean; // the tasks' sessions are listed under the room in the sidebar
}

export const DEFAULT_VIEW: RoomViewPrefs = { shows: 'channel', columns: [...BOARD_COLUMNS], compact: false, fold: true, sidebar: false };

export interface RoomViews {
  default?: RoomViewPrefs; // the user's for new rooms (and those with none of their own)
  rooms: Record<string, RoomViewPrefs>; // by room id
}

const KEY = 'roomViews';

// One as kept, from whatever was stored: a field of another shape falls back to the default's.
export function tidyView(v: unknown, base: RoomViewPrefs = DEFAULT_VIEW): RoomViewPrefs {
  const o = isObject(v) ? (v as Partial<Record<keyof RoomViewPrefs, unknown>>) : {};
  // One kept before rooms had a channel (it says no `shows`): the channel, its tasks' sessions out of the sidebar.
  const shows = OPENS.find((s) => s === o.shows);
  const columns = Array.isArray(o.columns) ? BOARD_COLUMNS.filter((c) => (o.columns as unknown[]).includes(c)) : base.columns;
  const bool = (k: 'compact' | 'fold' | 'sidebar') => (typeof o[k] === 'boolean' ? o[k] : base[k]);
  return { shows: shows ?? base.shows, columns: columns.length ? columns : [...BOARD_COLUMNS], compact: bool('compact'), fold: bool('fold'), sidebar: shows ? bool('sidebar') : base.sidebar };
}

export function viewsOf(v: unknown): RoomViews {
  const o = isObject(v) ? (v as { default?: unknown; rooms?: unknown }) : {};
  const rooms = isObject(o.rooms) ? Object.fromEntries(Object.entries(o.rooms).map(([id, r]) => [id, tidyView(r)])) : {};
  return { ...(o.default !== undefined && { default: tidyView(o.default) }), rooms };
}

export const loadRoomViews = async (): Promise<RoomViews> => viewsOf(await storageGet<unknown>('local', KEY));

// How a room is shown: its own, else the default for rooms.
export const viewOf = (views: RoomViews, roomId: string): RoomViewPrefs => views.rooms[roomId] ?? views.default ?? DEFAULT_VIEW;
export const sameView = (a: RoomViewPrefs, b: RoomViewPrefs) => JSON.stringify(tidyView(a)) === JSON.stringify(tidyView(b));

const serial = serialized(KEY);
const write = (change: (v: RoomViews) => RoomViews) => serial(async () => browser.storage.local.set({ [KEY]: change(await loadRoomViews()) }));

export const saveRoomView = (roomId: string, prefs: RoomViewPrefs): Promise<void> =>
  write((v) => ({ ...v, rooms: { ...v.rooms, [roomId]: tidyView(prefs) } }));

// Back to the default for rooms: its own is forgotten.
export const resetRoomView = (roomId: string): Promise<void> =>
  write((v) => {
    const { [roomId]: _was, ...rooms } = v.rooms;
    return { ...v, rooms };
  });

// Its view, the default of new rooms (and of those with none of their own).
export const saveDefaultRoomView = (prefs: RoomViewPrefs): Promise<void> => write((v) => ({ ...v, default: tidyView(prefs) }));

export const onRoomViewsChanged = (cb: () => void): (() => void) => watchKey('local', KEY, () => cb());
