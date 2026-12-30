// A conversation's title by the model (history/model-title, background/session-title): what is asked, the answer
// cleaned, which conversations get one, and that a title the user set always wins.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';
import type { ChatEvent, ChatRequest, LLMProvider, Message } from '../src/core/types';
import type { Settings } from '../src/storage/settings';

const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { cleanTitle, titleQuestion, typedIn, TITLE_MESSAGE_MAX } = await import('../src/history/model-title');
const { nameConversation, titleWanted } = await import('../src/background/session-title');
const { listConversations, loadConversation, renameConversation, saveConversation, setModelTitle, TITLE_MAX } = await import('../src/history/store');

const user = (text: string, more: Message['parts'] = []): Message => ({ role: 'user', parts: [{ type: 'text', text }, ...more] });
const answer = (text: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text }] });
const save = (id: string, history: Message[]) => saveConversation({ id, history, createdAt: 1, updatedAt: 2 });
const title = async (id: string) => (await loadConversation(id))?.title;
const saying = (reply: string | (() => AsyncIterable<ChatEvent>)) => {
  const chat = vi.fn((_r: ChatRequest, _s: AbortSignal): AsyncIterable<ChatEvent> => (typeof reply === 'function' ? reply() : (async function* () { yield { type: 'reasoning-delta', text: 'hm' }; yield { type: 'text-delta', text: reply }; })()));
  return { provider: { chat, listModels: async () => [] } as unknown as LLMProvider, chat };
};
const ask = (provider: LLMProvider, message = 'Find the cheapest cable', id = 'c') => nameConversation({ provider, model: 'm', conversationId: id, message }, [0, 1, 1]);

beforeEach(() => {
  storage.reset();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('the title asked of the model', () => {
  it('is asked with what the user typed alone, cut', () => {
    const first = user('Compare these', [{ type: 'text', text: '<untrusted_page_content/>', context: 'page' }]);
    expect(typedIn([first])).toBe('Compare these');
    expect(typedIn([{ role: 'user', parts: [{ type: 'text', text: 'Do {{it}}: x', shown: 'Do it' }] }])).toBe('Do it');
    expect(titleQuestion('Compare these')).toEqual({
      system: 'You name conversations. Answer with the title only: at most six words, in the language of the message, no quotes and no full stop.',
      user: '<first_message>\nCompare these\n</first_message>',
    });
    expect(titleQuestion('x'.repeat(5000)).user).toHaveLength(TITLE_MESSAGE_MAX + '<first_message>\n\n</first_message>'.length);
  });

  it.each([
    ['Cheapest USB cable', 'Cheapest USB cable'],
    ['  "Cheapest USB cable."\n', 'Cheapest USB cable'],
    ['«Cable más barato».', 'Cable más barato'],
    ['**Cheapest cable**', 'Cheapest cable'],
    ['\n\nCheapest   cable\nIt names what you asked.', 'Cheapest cable'],
    ["The users' cables", "The users' cables"],
    ['Is "blue" better?', 'Is "blue" better?'],
    ['安いケーブル。', '安いケーブル'],
    ['', ''],
    ['"".', ''],
    ['---', ''],
  ])('cleans %j', (reply, clean) => expect(cleanTitle(reply)).toBe(clean));

  it('is cut to the length of a title', () => {
    expect(cleanTitle('word '.repeat(40))).toHaveLength(TITLE_MAX);
    expect(cleanTitle('word '.repeat(40)).endsWith('…')).toBe(true);
  });
});

describe('naming a conversation', () => {
  it('asks once with thinking off, no tools and nothing else, and keeps the title across saves', async () => {
    await save('c', [user('Find the cheapest cable')]);
    const { provider, chat } = saying('"Cheapest cable."');
    await ask(provider);
    expect(chat).toHaveBeenCalledOnce();
    const request = chat.mock.calls[0]![0];
    expect(request).toEqual({ model: 'm', thinking: 'off', conversationId: 'c', ...{ system: titleQuestion('').system }, messages: [{ role: 'user', parts: [{ type: 'text', text: titleQuestion('Find the cheapest cable').user }] }] });
    expect(await loadConversation('c')).toMatchObject({ title: 'Cheapest cable', titleByModel: true });
    await save('c', [user('Find the cheapest cable'), answer('Here'), user('And the longest?')]);
    expect(await listConversations()).toMatchObject([{ title: 'Cheapest cable', titleByModel: true, turns: 2 }]);
  });

  it('leaves the cut message when it fails, is cut off or says nothing usable', async () => {
    await save('c', [user('Find the cheapest cable')]);
    await ask(saying('" "').provider);
    await ask(saying(async function* () { yield { type: 'text-delta', text: 'Half a ti' }; throw new Error('down'); }).provider);
    expect(await loadConversation('c')).toMatchObject({ title: 'Find the cheapest cable' });
    expect((await loadConversation('c'))!.titleByModel).toBeUndefined();
  });

  it('asks nothing with nothing typed', async () => {
    const { provider, chat } = saying('A title');
    await ask(provider, '  ');
    expect(chat).not.toHaveBeenCalled();
  });

  it('never replaces a title the user set, also while the request was in flight', async () => {
    await save('c', [user('Find the cheapest cable')]);
    await ask(saying(async function* () { await renameConversation('c', 'Mine'); yield { type: 'text-delta', text: 'Its own' }; }).provider);
    expect(await loadConversation('c')).toMatchObject({ title: 'Mine', titleSetByUser: true });
  });

  it('waits for the chat to have saved it, and never brings back one deleted', async () => {
    const saved = ask(saying('Cheapest cable').provider);
    await save('c', [user('Find the cheapest cable')]);
    await saved;
    expect(await title('c')).toBe('Cheapest cable');
    await ask(saying('Gone').provider, 'Hi', 'none');
    expect(await loadConversation('none')).toBeUndefined();
  });

  it('is set once; renamed to empty, the cut message is back', async () => {
    await save('c', [user('Find the cheapest cable')]);
    await setModelTitle('c', 'First');
    await setModelTitle('c', 'Second');
    expect(await title('c')).toBe('First');
    await renameConversation('c', 'Mine');
    expect(await title('c')).toBe('Mine');
    await renameConversation('c', ' ');
    expect(await loadConversation('c')).toMatchObject({ title: 'Find the cheapest cable', titleSetByUser: false });
    await save('c', [user('Find the cheapest cable'), answer('x')]);
    expect(await title('c')).toBe('Find the cheapest cable');
  });
});

describe('which conversations the model names', () => {
  const settings = (history?: object) => ({ providers: [], ...(history && { history }) }) as unknown as Settings;
  const msg = { wantsTitle: true, history: [user('Hi')], conversationId: 'c' };
  const of = (change: object, more: object = {}, s = settings()) => titleWanted({ ...msg, ...change }, s, { ...more });

  it("the user's own, on its first message, by default", () => expect(of({})).toBe(true));
  it.each([
    ['one the chat did not ask for (regenerated, an action of the page widget, a watch)', { wantsTitle: undefined }, {}],
    ['one that already has turns', { history: [user('Hi'), answer('Hello'), user('Go on')] }, {}],
    ['a temporary one', { temporary: true }, {}],
    ["a room task's", { roomTask: 2 }, {}],
    ['one with no id', { conversationId: undefined }, {}],
    ["a scheduled task's run", {}, { away: {} }],
    ["a room's", {}, { room: {} }],
    ["EmptyAgent's or a moderator's", {}, { bare: true }],
  ])('not %s', (_name, change, more) => expect(of(change, more)).toBe(false));
  it('not with the setting off, nor with the history off', () => {
    expect(of({}, {}, settings({ modelTitles: false }))).toBe(false);
    expect(of({}, {}, settings({ enabled: false }))).toBe(false);
    expect(of({}, {}, settings({ enabled: true }))).toBe(true);
  });
});
