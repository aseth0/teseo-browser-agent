// Rooms of the Agents Panel (rooms/): the store, the moderator a room's chat runs as, and how a room's
// row is kept and its chat addressed (manager/).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';
import type { AgentProfile } from '../src/agents/profiles';

const storage = fakeStorage();
const secrets = fakeSecretDb();
vi.mock('../src/storage/secret-db', () => secrets);
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { DEFAULT_LIMITS, deleteRoom, listRooms, roomOf, roomProject, roomsOf, saveRoom, setRoomConversation, clearRoomConversation, tidyRoom } = await import('../src/rooms/store');
const { MODERATOR_ID, isModerator, moderatorFor, roomAgents } = await import('../src/rooms/moderator');
const { agentById } = await import('../src/agents/profiles');
const { PROJECT_COLORS } = await import('../src/projects/store');
const { restoredOf, savedOf } = await import('../src/manager/saved');
const { chatUrl } = await import('../src/manager/protocol');
const { buildSystemPrompt } = await import('../src/context/request');

beforeEach(() => storage.reset());

const agent = (id: string, more: Partial<AgentProfile> = {}): AgentProfile => ({
  id, enabled: true, name: id[0]!.toUpperCase() + id.slice(1), description: `${id} things`, instructions: '', tools: [], skills: [], templates: [], sites: {}, canAsk: false, canBeAsked: true, ...more,
});

describe('rooms: the store', () => {
  it('a room is tidied as kept: its mark, colour, agents once each and limits in range', () => {
    const r = tidyRoom({ name: '  Team offsite ', color: 'red', members: ['a', 'a', 'b', 3 as unknown as string], limits: { replies: 99, handovers: 2, hangMinutes: 0 } });
    expect(r).toMatchObject({ name: 'Team offsite', mark: 'T', color: PROJECT_COLORS[0], members: ['a', 'b'], limits: { replies: DEFAULT_LIMITS.replies, handovers: 2, hangMinutes: DEFAULT_LIMITS.hangMinutes } });
    expect(r).not.toHaveProperty('description');
    expect(r).not.toHaveProperty('conversationId');
    expect(tidyRoom({ name: 'X' }).limits).toEqual(DEFAULT_LIMITS);
  });

  it('saves, changes, keeps the conversation and deletes; another shape is left out', async () => {
    const r = await saveRoom({ name: 'Offsite', members: ['research'] });
    expect(await listRooms()).toEqual([r]);
    await saveRoom({ ...r, description: 'Eight people in May' });
    await setRoomConversation(r.id, 'c1');
    expect(await listRooms()).toMatchObject([{ id: r.id, description: 'Eight people in May', conversationId: 'c1' }]);
    // Started over: opened again, it goes on with no conversation; another room keeps its own.
    const other = await saveRoom({ name: 'Other', conversationId: 'c2' });
    await clearRoomConversation(r.id);
    expect((await listRooms()).find((x) => x.id === r.id)).not.toHaveProperty('conversationId');
    expect((await listRooms()).find((x) => x.id === other.id)?.conversationId).toBe('c2');
    await deleteRoom(other.id);
    await expect(saveRoom({ name: '  ' })).rejects.toThrow('A room needs a name.');
    expect(roomsOf([{ id: 1, name: 'x' }, { id: 'y', name: ' ' }, 'z'])).toEqual([]);
    await deleteRoom(r.id);
    expect(await listRooms()).toEqual([]);
  });

  it("deletes its board in the board's lock: a change of it under way is not written back after", async () => {
    // Web Locks as the browser has them: one turn at a time per name.
    const queues = new Map<string, Promise<unknown>>();
    const request = (name: string, fn: () => Promise<unknown>) => {
      const next = (queues.get(name) ?? Promise.resolve()).then(fn, fn);
      queues.set(name, next.catch(() => undefined));
      return next;
    };
    vi.stubGlobal('navigator', { locks: { request } });
    try {
      const { boardKey, EMPTY_BOARD } = await import('../src/rooms/board');
      const r = await saveRoom({ name: 'Offsite' });
      // A change of its board under way (as changeBoard: read, then written, in its lock) while it is deleted.
      let release!: () => void;
      const held = new Promise<void>((done) => (release = done));
      const writing = request(boardKey(r.id), async () => {
        await held;
        await storage.local.set({ [boardKey(r.id)]: { ...EMPTY_BOARD, rounds: [{ n: 1, userMessage: 'Plan it', at: 0 }] } });
      });
      const deleting = deleteRoom(r.id);
      await new Promise((done) => setTimeout(done, 10));
      release();
      await Promise.all([writing, deleting]);
      expect((await storage.local.get(boardKey(r.id)))[boardKey(r.id)]).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('is found by a run\'s projectId, and gives its runs a project with its memory', () => {
    const r = tidyRoom({ id: 'r1', name: 'Offsite', description: 'May', memory: 'internal' });
    expect(roomOf({ projectId: 'r1' }, [r])).toBe(r);
    expect(roomOf({}, [r])).toBeUndefined();
    expect(roomProject(r)).toEqual({ id: 'r1', name: 'Offsite', description: 'May', memory: 'internal' });
  });
});

describe('rooms: the moderator', () => {
  const agents = [agent('research'), agent('writer'), agent('off', { enabled: false }), agent('mute', { canBeAsked: false })];
  const room = tidyRoom({ name: 'Offsite', description: 'Eight people in May.', members: ['research', 'off', 'mute', 'gone', 'writer'], moderatorInstructions: 'Prefer Research.' });

  it('is found by its id wherever an agent is, with no tool, site or page', () => {
    const m = agentById([], MODERATOR_ID);
    expect(isModerator(m)).toBe(true);
    expect(m).toMatchObject({ name: 'Moderator', tools: ['user.ask'], sites: {}, onlyItsSites: true, canAsk: false, canBeAsked: false });
  });

  it('reads only the room\'s agents that can still be asked, and is told the room in its instructions', () => {
    expect(roomAgents(room, agents).map((a) => a.id)).toEqual(['research', 'writer']);
    const m = moderatorFor(room, agents);
    expect(m.instructions).toContain('You coordinate who answers in the room "Offsite": Eight people in May.');
    expect(m.instructions).toContain('Agents in the room:\n- Research: research things\n- Writer: writer things\n');
    expect(m.instructions.endsWith('\n\nPrefer Research.')).toBe(true);
    expect(moderatorFor(tidyRoom({ name: 'Empty' }), agents).instructions).toContain('(none: the room has no agent that can be asked)');
  });

  it('its system prompt has no page instructions, and its instructions under the agent heading', () => {
    const system = buildSystemPrompt({ settings: { providers: [], systemPrompt: 'Be brief.', history: { enabled: false }, memory: { enabled: true } }, skills: [], templates: [], agent: moderatorFor(room, agents) });
    expect(system).toContain('## Agent: Moderator\nYou are Moderator, one of the user\'s agents. Where an agent\'s name appears (the author of a note or of a memory item, a list of agents, a room), "Moderator" is you, and any other name is another agent.\nYou coordinate who answers in the room "Offsite"');
    expect(system).not.toContain('## Project');
  });
});

describe('rooms: the moderator\'s row', () => {
  it('is kept with its room, and its chat is told the room', () => {
    const row = { key: 'room:r1', tabId: 7, agentId: MODERATOR_ID, projectId: 'r1', roomId: 'r1', conversationId: 'c1' };
    const saved = savedOf([row]);
    expect(saved).toEqual([expect.objectContaining({ roomId: 'r1', projectId: 'r1' })]);
    expect(restoredOf(saved, new Set(['c1']))).toEqual([expect.objectContaining({ key: 'room:r1', roomId: 'r1', stopped: true })]);
    expect(chatUrl(7, MODERATOR_ID, 'c1', { key: 'room:r1', project: 'r1', room: 'r1' })).toBe('sidepanel.html?tab=7&manager&agent=room-moderator&conversation=c1&row=room%3Ar1&project=r1&room=r1');
  });
});
