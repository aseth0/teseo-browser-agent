// Rooms (the Agents Panel): several agents on one piece of work, with a moderator that gives each a task
// on the room's board and answers the user. Only in this browser (storage.local), under a key of their own:
// `projects` is rewritten whole by builds that know no rooms, which would drop what a room adds.
// A room's conversations are saved with its id as their project (ConversationMeta.projectId): the Agents
// Panel lists them under the room, and a build that knows no rooms counts them as of no project.
import { browser } from 'wxt/browser';
import { isObject } from '../core/util';
import { storageList } from '../storage/area';
import { serialized } from '../storage/serial';
import { watchKey } from '../storage/watch';
import { resetRoomView } from './views';
import { DESCRIPTION_MAX, NAME_MAX, PROJECT_COLORS, markOf, type RunProject } from '../projects/store';

export interface RoomLimits {
  replies: number; // agent replies on one task (comments that wake an agent), at most
  handovers: number; // times an agent hands over to another (@name in its answer) for one message of the user's, at most
  hangMinutes: number; // an agent working this long without a step is said in the channel to be hung
}

export interface Room {
  id: string;
  name: string;
  mark: string; // what its box shows: a letter or an emoji
  color: string; // one of PROJECT_COLORS
  description?: string; // what it is about, in the user's words: every agent of the room is told it
  memory?: 'internal'; // its runs are given only the memory items saved in it (none: those of outside too)
  members: string[]; // the agents of the room (ids of agents that Can be asked), in the user's order
  moderatorInstructions?: string; // added to the moderator's own
  limits: RoomLimits;
  conversationId?: string; // the moderator's conversation: the room's own, once saved
  createdAt: number;
}

export const DEFAULT_LIMITS: RoomLimits = { replies: 3, handovers: 6, hangMinutes: 10 };
export const LIMIT_RANGES: Record<keyof RoomLimits, [number, number]> = { replies: [0, 10], handovers: [0, 20], hangMinutes: [1, 120] };
export const INSTRUCTIONS_MAX = 2000;
const KEY = 'rooms';

const limitOf = (v: unknown, k: keyof RoomLimits) => {
  const [lo, hi] = LIMIT_RANGES[k];
  return Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : DEFAULT_LIMITS[k];
};

// A room as kept, from what was typed: its name trimmed and cut, one mark (the name's first letter when
// none), a colour of the palette, its agents once each, and limits in their ranges.
export function tidyRoom(r: Pick<Room, 'name'> & Partial<Room>, taken: readonly { id: string }[] = []): Room {
  const name = r.name.trim().slice(0, NAME_MAX);
  const mark = [...(r.mark ?? '').trim()].slice(0, 2).join('') || markOf(name);
  const color = PROJECT_COLORS.find((c) => c === r.color) ?? PROJECT_COLORS[taken.length % PROJECT_COLORS.length]!;
  const description = typeof r.description === 'string' ? r.description.trim().slice(0, DESCRIPTION_MAX) : '';
  const instructions = typeof r.moderatorInstructions === 'string' ? r.moderatorInstructions.trim().slice(0, INSTRUCTIONS_MAX) : '';
  const members = [...new Set((Array.isArray(r.members) ? r.members : []).filter((m): m is string => typeof m === 'string' && !!m))];
  const given = isObject(r.limits) ? (r.limits as Partial<RoomLimits>) : {};
  const limits = { replies: limitOf(given.replies, 'replies'), handovers: limitOf(given.handovers, 'handovers'), hangMinutes: limitOf(given.hangMinutes, 'hangMinutes') };
  const conversationId = typeof r.conversationId === 'string' && r.conversationId ? r.conversationId : undefined;
  return {
    id: r.id ?? crypto.randomUUID(), name, mark, color, ...(description && { description }), ...(r.memory === 'internal' && { memory: 'internal' as const }),
    members, ...(instructions && { moderatorInstructions: instructions }), limits, ...(conversationId && { conversationId }), createdAt: r.createdAt ?? Date.now(),
  };
}

// Those that can be read: one of another shape (another build's) is left out.
export const roomsOf = (v: unknown): Room[] =>
  (Array.isArray(v) ? v : []).filter((r): r is Room => isObject(r) && typeof r.id === 'string' && typeof r.name === 'string' && !!r.name.trim()).map((r) => tidyRoom(r));

export const listRooms = async (): Promise<Room[]> => roomsOf(await storageList<unknown>('local', KEY));

const serial = serialized('rooms');
const write = (change: (list: Room[]) => Room[]) => serial(async () => browser.storage.local.set({ [KEY]: change(await listRooms()) }));

// A new one (no id) goes last; one that exists is changed where it is. A name is needed.
export async function saveRoom(r: Pick<Room, 'name'> & Partial<Room>): Promise<Room> {
  if (!r.name.trim()) throw new Error('A room needs a name.');
  let saved!: Room;
  await write((list) => {
    saved = tidyRoom(r, list);
    return list.some((o) => o.id === saved.id) ? list.map((o) => (o.id === saved.id ? saved : o)) : [...list, saved];
  });
  return saved;
}

// The moderator's conversation, once its chat has saved it: the room goes on with it when opened again.
export const setRoomConversation = (id: string, conversationId: string): Promise<void> =>
  write((list) => list.map((r) => (r.id === id ? { ...r, conversationId } : r)));

// The room starts over (a new conversation of its moderator's): opened again, it goes on with none.
export const clearRoomConversation = (id: string): Promise<void> =>
  write((list) =>
    list.map((r) => {
      if (r.id !== id) return r;
      const { conversationId: _was, ...rest } = r;
      return rest;
    }),
  );

// Its board goes with it, and its view; its conversations stay in the history, as those of no project.
export async function deleteRoom(id: string): Promise<void> {
  await write((list) => list.filter((r) => r.id !== id));
  // In the board's own lock (rooms/board changeBoard): a change of it under way is not written back after.
  const board = `room-board:${id}`; // rooms/board boardKey (it imports this module's types)
  await serialized(board)(() => browser.storage.local.remove(board));
  await resetRoomView(id); // and how it was shown
}

export const onRoomsChanged = (cb: () => void): (() => void) => watchKey('local', KEY, () => cb());

// The room a conversation or a run is of (its projectId), while it still exists.
export const roomOf = (of: { projectId?: string }, rooms: readonly Room[]): Room | undefined => (of.projectId ? rooms.find((r) => r.id === of.projectId) : undefined);

// What its runs are told of it as of a project: its memory goes by it (memory/store memoryFor).
export const roomProject = (r: Room): RunProject => ({ id: r.id, name: r.name, ...(r.description && { description: r.description }), ...(r.memory && { memory: r.memory }) });
