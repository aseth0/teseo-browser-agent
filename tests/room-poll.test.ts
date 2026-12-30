// Who would answer a message that names nobody: the question each agent of a room gets, its yes or no, and what the
// moderator is then given (rooms/poll, background/room-poll).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';
import type { ChatEvent, ChatRequest } from '../src/core/types';

const storage = fakeStorage();
const chat = vi.fn<(r: ChatRequest) => AsyncIterable<ChatEvent>>();
const settings = { providers: [{ id: 'p1', name: 'Example', baseURL: 'https://api.example.test/v1', apiKey: '', defaultModel: 'base' }], activeProviderId: 'p1', systemPrompt: '' };
vi.mock('../src/storage/secret-db', () => fakeSecretDb());
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
vi.mock('../src/background/settings', () => ({ settingsNow: () => Promise.resolve(settings) }));
vi.mock('../src/providers/provider-access', () => ({ unreachable: () => Promise.resolve(undefined), gatedProvider: () => Promise.resolve({ chat }) }));

const { pollRoom } = await import('../src/background/room-poll');
const { polledMessage, saysYes } = await import('../src/rooms/poll');
const { agentStore, newAgentProfile } = await import('../src/agents/profiles');
const { changeBoard } = await import('../src/rooms/board');
const { saveRoom } = await import('../src/rooms/store');

const agent = (id: string, more = {}) => agentStore.save({ ...newAgentProfile(), id, name: id, description: `${id} things`, instructions: `You are the ${id}.`, enabled: true, canBeAsked: true, ...more });
const reply = async function* (text: string): AsyncIterable<ChatEvent> { yield { type: 'text-delta', text }; };
const asked = (r: ChatRequest) => r.messages[0]!.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('');

beforeEach(() => { storage.reset(); chat.mockReset(); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });

describe('who would answer in a room', () => {
  it('reads a yes, whatever goes around it, and nothing else as one', () => {
    for (const yes of ['yes', 'Yes.', '**YES**', ' "yes", I can', 'Sí', 'si, claro']) expect(saysYes(yes), yes).toBe(true);
    for (const no of ['no', 'No, yes is for others', '', 'yesterday', 'siempre', 'I would say yes']) expect(saysYes(no), no).toBe(false);
  });

  it('asks each agent with its own model, its instructions and the channel, no tools; one that fails does not want to', async () => {
    await agent('scout', { providerId: 'p1', model: 'own' });
    await agent('writer');
    await agent('broken');
    const room = await saveRoom({ name: 'Offsite', members: ['scout', 'writer', 'broken'] });
    await changeBoard(room.id, (b) => ({ board: { ...b, rounds: [{ n: 1, userMessage: 'Plan it.', at: 5 }] }, result: undefined }));
    chat.mockImplementation((r) => {
      if (r.system?.includes('broken')) throw new Error('down');
      return reply(r.system?.includes('scout') ? 'Yes' : 'no');
    });
    expect(await pollRoom(room.id, 'Hello, all')).toEqual({ yes: ['scout'], no: ['writer', 'broken'] });
    const [first, second] = chat.mock.calls.map(([r]) => r);
    expect([first!.model, second!.model]).toEqual(['own', 'base']);
    expect(first!.system).toBe('## Agent: scout\nYou are scout, one of the user\'s agents. Where an agent\'s name appears (the author of a note or of a memory item, a list of agents, a room), "scout" is you, and any other name is another agent.\nYou are the scout.');
    expect(first!.tools).toBeUndefined();
    expect(asked(first!)).toContain('these agents:\n- writer: writer things\n- broken: broken things\n\nSaid in the channel before:\n- The user: Plan it.\n\nThe user wrote to everyone: Hello, all\n');
  });

  it('the moderator gets the message with who said what; its chat shows the message alone', () => {
    expect(polledMessage('Hello', { yes: ['scout', 'writer'], no: [] })).toEqual({ text: 'Hello\n\nAsked whether they would answer:\nYes: scout, writer\nNo: (none)', shown: 'Hello', votes: { yes: ['scout', 'writer'], no: [] } });
    expect(polledMessage('Hello')).toEqual({ text: 'Hello', shown: 'Hello' });
  });
});
