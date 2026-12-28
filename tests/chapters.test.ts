// Chapters of a conversation (ui/chat/chapters): kept on their message, saved and imported with the
// conversation, gone with a message that goes, and never part of what the model gets.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Compaction, Message } from '../src/core/types';
import { fakeBrowser, fakeStorage, mockFetch } from './fakes/browser';
import { collect, sseResponse, TOOL_SETTINGS } from './helpers';

const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));

const { chapterOf, chapterTitle, chaptersOf, defaultChapterTitle, onlyChaptersChanged, withChapter, CHAPTER_TITLE_MAX } = await import('../src/ui/chat/chapters');
const { turnsOf } = await import('../src/ui/chat/turns');
const { exportAll, importAll, keptHistory, loadConversation, readConversations, saveConversation } = await import('../src/history/store');
const { conversationToSave } = await import('../src/history/when-to-save');
const { transcriptOf } = await import('../src/history/read');
const { savedTurns, turnsText } = await import('../src/history/turns');
const { ALL_PARTS, withCompaction } = await import('../src/context/compaction');
const { requestView } = await import('../src/context/request-view');
const { OpenAICompatProvider } = await import('../src/providers/openai-compat');
const { markStopped } = await import('../src/core/messages');
const { agentActions } = await import('../src/entrypoints/sidepanel/agent-actions');
const { createAgentStore } = await import('../src/entrypoints/sidepanel/agent-store');
const { agentReducer, initialAgentState } = await import('../src/entrypoints/sidepanel/agent-state');
const { keyOf } = await import('../src/ui/keys');

const user = (text: string): Message => ({ role: 'user', parts: [{ type: 'text', text }, { type: 'text', text: '<untrusted_page_content/>', context: 'page', source: 'page-block' }] });
const answer = (text: string): Message => ({ role: 'assistant', parts: [{ type: 'reasoning', text: 'thinking' }, { type: 'text', text }] });
const call: Message = { role: 'assistant', parts: [{ type: 'tool_call', id: 'c1', name: 'browser__read_page', args: {} }] };
const result: Message = { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'c1', content: 'page text '.repeat(60) }] };
const conversation = (): Message[] => [user('Log in to the store at shop.example.com'), call, result, answer('Logged in.'), user('Compare the prices of the two plans'), answer('Plan B is cheaper.')];
// The same conversation with a chapter on a message of yours and on an answer.
const withChapters = (history: Message[]) => withChapter(withChapter(history, history[0]!, 'Login'), history[5]!, 'Prices');

beforeEach(() => storage.reset());

describe('a chapter title', () => {
  it("starts as the message's first words, cut at a word", () => {
    expect(defaultChapterTitle(user('Compare the prices'))).toBe('Compare the prices');
    expect(defaultChapterTitle(user('Compare the prices of the two plans on the pricing page and the checkout'))).toBe('Compare the prices of the two plans on…');
    expect(defaultChapterTitle(answer('## Plan **B** is   cheaper'))).toBe('Plan B is cheaper');
    expect(defaultChapterTitle({ role: 'user', parts: [{ type: 'text', text: 'page', context: 'page' }] })).toBe('Chapter');
  });

  it('is one line, not too long, and the default when left empty', () => {
    const m = user('Compare the prices');
    expect(chapterTitle('  Pricing\n plans ', m)).toBe('Pricing plans');
    expect(chapterTitle('   ', m)).toBe('Compare the prices');
    expect(chapterTitle('x'.repeat(200), m)).toHaveLength(CHAPTER_TITLE_MAX);
  });
});

describe('chapters in the history', () => {
  it('start, change and go on the message itself, the rest of the history untouched', () => {
    const history = conversation();
    const one = withChapter(history, history[4]!, 'Prices');
    expect(one[4]).toEqual({ ...history[4], chapter: 'Prices' });
    expect(one.filter((m, i) => m !== history[i])).toHaveLength(1);
    expect(keyOf(one[4]!)).toBe(keyOf(history[4]!)); // its view stays as it was
    const renamed = withChapter(one, one[4]!, 'Plans');
    expect(renamed[4]!.chapter).toBe('Plans');
    const removed = withChapter(renamed, renamed[4]!, undefined);
    expect(removed[4]).toEqual(history[4]);
    expect(removed[4]).not.toHaveProperty('chapter');
  });

  it('leaves the history as it is for a message no longer in it, or with nothing to change', () => {
    const history = withChapters(conversation());
    expect(withChapter(history, user('gone'), 'X')).toBe(history);
    expect(withChapter(history, history[0]!, 'Login')).toBe(history);
  });

  it('are listed in order, a compacted one marked, none for a tool result or a blank title', () => {
    const history = withChapters(conversation());
    expect(chaptersOf(history).map((c) => [c.title, c.index, c.compacted])).toEqual([['Login', 0, false], ['Prices', 5, false]]);
    const compaction: Compaction = { at: 1, turns: 1, trimmed: ALL_PARTS, before: 0, after: 0 };
    expect(chaptersOf(withCompaction(history, 4, compaction)).map((c) => c.compacted)).toEqual([true, false]);
    // A tool call or result has no divider to go to; a blank title is none.
    const odd = history.map((m, i) => (i === 1 ? { ...m, chapter: 'Call' } : i === 2 ? { ...m, chapter: 'Result' } : i === 3 ? { ...m, chapter: '  ' } : m));
    expect(chaptersOf(odd).map((c) => c.title)).toEqual(['Login', 'Prices']);
  });

  it('are none where the title is not text (another build, a backup edited by hand), and nothing breaks', () => {
    const odd = conversation().map((m, i) => (i === 0 ? { ...m, chapter: 42 } : i === 4 ? { ...m, chapter: { title: 'x' } } : m)) as unknown as Message[];
    expect(odd.map(chapterOf).filter(Boolean)).toEqual([]);
    expect(chaptersOf(odd)).toEqual([]);
    expect(onlyChaptersChanged(odd, withChapter(odd, odd[0]!, 'Login'))).toBe(true);
    expect(chapterOf(withChapter(odd, odd[0]!, 'Login')[0]!)).toBe('Login');
    const at = (history: Message[]) => ({ id: 'a', history, live: [], busy: false });
    expect(conversationToSave(at(conversation()), at(odd))).toBeUndefined();
  });

  it("keep the views of a message's pieces when one starts there (what is unfolded stays)", () => {
    const history = conversation();
    const pinned = withChapter(history, history[5]!, 'Prices');
    const [before, after] = [turnsOf(history)[1]!, turnsOf(pinned)[1]!];
    expect(after.answer).not.toBe(before.answer);
    expect(keyOf(after.answer!)).toBe(keyOf(before.answer!));
    expect(keyOf(pinned[5]!)).toBe(keyOf(history[5]!));
  });

  it('stay through a compaction and a stop, which keep every message', () => {
    const history = withChapters(conversation());
    const compaction: Compaction = { at: 1, turns: 1, trimmed: ALL_PARTS, before: 0, after: 0 };
    expect(chaptersOf(withCompaction(history, 4, compaction)).map((c) => c.title)).toEqual(['Login', 'Prices']);
    expect(chaptersOf(markStopped(history, [])).map((c) => c.title)).toEqual(['Login', 'Prices']);
  });

  it('tell a change of chapters alone from any other change (the chat stays where you read)', () => {
    const history = conversation();
    const pinned = withChapters(history);
    expect(onlyChaptersChanged(history, pinned)).toBe(true);
    expect(onlyChaptersChanged(pinned, history)).toBe(true);
    expect(onlyChaptersChanged(history, history)).toBe(false);
    expect(onlyChaptersChanged(history, [...history, user('more')])).toBe(false);
    expect(onlyChaptersChanged(history, history.map((m, i) => (i === 5 ? { ...m, chapter: 'X', stopped: true } : m)))).toBe(false);
  });
});

// The chat's actions on a store of its own: the history as each leaves it.
function chat(history: Message[], busy = false) {
  const store = createAgentStore({ ...initialAgentState('conv-1'), history, busy });
  const sent: Message[][] = [];
  const port = {
    post: () => true,
    connectAndPost: (msg: { type: string; history?: Message[] }) => (msg.history && sent.push(msg.history), undefined),
    setStopped: () => {},
    newRun: () => 1,
  };
  const actions = agentActions(store, port as unknown as Parameters<typeof agentActions>[1]);
  return { store, actions, sent };
}

describe('a chapter whose message goes', () => {
  it('stays on your message sent again, and goes with the messages dropped after it', () => {
    const pinned = withChapters(conversation());
    const { store, actions, sent } = chat(withChapter(pinned, pinned[4]!, 'Plans'));
    actions.regenerate(store.shown().history[4]!, {} as never);
    const history = store.shown().history;
    expect(history).toHaveLength(5); // the answer with the chapter "Prices" went
    expect(chaptersOf(history).map((c) => [c.title, c.index])).toEqual([['Login', 0], ['Plans', 4]]);
    expect(chaptersOf(history).every((c) => history[c.index] === c.message)).toBe(true); // never a message that is not there
    expect(sent).toEqual([history]);
  });

  it('is set and taken away by the chat, on the conversation open', () => {
    const { store, actions } = chat(conversation());
    actions.setChapter(store.shown().history[0]!, 'Login');
    expect(store.shown().history[0]!.chapter).toBe('Login');
    actions.setChapter(store.shown().history[0]!, undefined);
    expect(store.shown().history[0]).not.toHaveProperty('chapter');
    const before = store.shown().history;
    actions.setChapter(user('not in this conversation'), 'X');
    expect(store.shown().history).toBe(before);
  });

  it('is set while a turn runs, also on your message the turn has since replaced with a copy', () => {
    const { store, actions } = chat(conversation().slice(0, 5), true);
    const shown = store.shown().history[4]!; // as the chat showed it when the pin was pressed
    store.dispatch({ type: 'event', event: { type: 'tool-match', match: { groups: [], offered: [] } } as never });
    const copy = store.shown().history[4]!;
    expect(copy).not.toBe(shown);
    expect(keyOf(copy)).toBe(keyOf(shown)); // the turn's copy keeps its key: its view, the title being typed, stay
    actions.setChapter(shown, 'Prices');
    expect(store.shown().busy).toBe(true);
    expect(chaptersOf(store.shown().history).map((c) => c.title)).toEqual(['Prices']);
  });

  it('pinned since the run started is not lost when the run, gone on away, comes back to the chat', () => {
    // The run started on the first two turns' history; the chat showed it as saved mid-turn, with
    // the chapters pinned meanwhile. The run sends its start again, then what it added since.
    const start = conversation().slice(0, 5);
    const added = answer('Plan B is cheaper.');
    const shown = withChapters([...start, added]);
    const clone = <T,>(x: T): T => structuredClone(x);
    let s = { ...initialAgentState('conv-1'), history: markStopped(shown, []) };
    s = agentReducer(s, { type: 'event', event: { type: 'resume', history: clone(start) } });
    expect(s.busy).toBe(true);
    expect(chaptersOf(s.history).map((c) => c.title)).toEqual(['Login']);
    s = agentReducer(s, { type: 'event', event: { type: 'message', message: clone(added) } });
    s = agentReducer(s, { type: 'event', event: { type: 'done' } });
    expect(chaptersOf(s.history).map((c) => [c.title, c.index])).toEqual([['Login', 0], ['Prices', 5]]);
    expect(s.chaptersFrom).toBeUndefined();
    // A later run's messages take none.
    s = agentReducer({ ...s, busy: true }, { type: 'event', event: { type: 'message', message: user('next') } });
    expect(s.history.at(-1)).not.toHaveProperty('chapter');
  });
});

describe('chapters saved with the conversation', () => {
  it('are kept by a save and read back when the conversation is opened', async () => {
    const history = withChapters(conversation());
    await saveConversation({ id: 'a', history, createdAt: 1, updatedAt: 1 });
    expect(chaptersOf((await loadConversation('a'))!.history).map((c) => c.title)).toEqual(['Login', 'Prices']);
    expect(keptHistory(history)[0]!.chapter).toBe('Login');
  });

  it('survive an export and an import, and a conversation exported alone', async () => {
    await saveConversation({ id: 'a', history: withChapters(conversation()), createdAt: 1, updatedAt: 1 });
    const json = await exportAll();
    storage.reset();
    expect(await importAll(json)).toBe(1);
    expect(chaptersOf((await loadConversation('a'))!.history).map((c) => c.title)).toEqual(['Login', 'Prices']);
    const alone = readConversations(JSON.stringify({ id: 'b', title: 'B', history: withChapters(conversation()) })).conversations[0]!;
    expect(chaptersOf(alone.history).map((c) => c.title)).toEqual(['Login', 'Prices']);
  });

  it('are saved at once when they change: quietly between turns, as stopped while one runs', () => {
    const at = (history: Message[], busy = false) => ({ id: 'a', history, live: [], busy });
    const history = conversation();
    const pinned = withChapters(history);
    expect(conversationToSave(at(history), at(pinned))).toEqual({ id: 'a', history: pinned, quiet: true });
    expect(conversationToSave(at(pinned), at(withChapter(pinned, pinned[0]!, 'Sign in')))).toMatchObject({ id: 'a', quiet: true });
    expect(conversationToSave(at(pinned), at(history))).toEqual({ id: 'a', history, quiet: true });
    // While a turn runs (the panel may close before it ends): saved as the mid-turn saves are.
    const midTurn = conversationToSave(at(history, true), at(pinned, true));
    expect(midTurn).toMatchObject({ id: 'a', midTurn: true });
    expect(chaptersOf(midTurn!.history).map((c) => c.title)).toEqual(['Login', 'Prices']);
    expect(conversationToSave(at(history), at(history))).toBeUndefined();
    expect(conversationToSave(at(history, true), at(history, true))).toBeUndefined();
  });

  it('saved quietly, leave the conversation where it was in the history, with its model and agent', async () => {
    await saveConversation({ id: 'a', history: conversation(), createdAt: 1, updatedAt: 100, model: 'model-a', agentId: 'x', agent: 'X' });
    await saveConversation({ id: 'b', history: conversation(), createdAt: 2, updatedAt: 200 });
    await saveConversation({ id: 'a', history: withChapters(conversation()), createdAt: 300, updatedAt: 300, model: 'model-b' }, { keepDays: 1 }, { quiet: true });
    const a = (await loadConversation('a'))!;
    expect(chaptersOf(a.history).map((c) => c.title)).toEqual(['Login', 'Prices']);
    expect([a.updatedAt, a.model, a.agentId, a.agent]).toEqual([100, 'model-a', 'x', 'X']);
    // The retention did not run (both are older than a day): the next save of a turn runs it.
    expect(await loadConversation('b')).toBeDefined();
    await saveConversation({ id: 'a', history: withChapters(conversation()), createdAt: 300, updatedAt: Date.now() }, { keepDays: 1 });
    expect(await loadConversation('b')).toBeUndefined();
  });
});

describe('nothing of the chapters reaches the model', () => {
  // The body of the chat request for a conversation, as the provider sends it.
  const requestBody = async (history: Message[]) => {
    const fetchMock = mockFetch(sseResponse([`data: ${JSON.stringify({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] })}\n\n`, 'data: [DONE]\n\n']));
    const view = requestView(TOOL_SETTINGS, 'System prompt', history);
    const provider = new OpenAICompatProvider({ baseURL: 'https://llm.test/v1', apiKey: 'k' });
    await collect(provider.chat({ model: 'm', system: view.system, messages: view.messages, conversationId: 'conv-1' }, new AbortController().signal));
    return fetchMock.mock.calls[0]![1].body as string;
  };

  it('the request for a conversation with chapters is the same as without them', async () => {
    const history = conversation();
    const plain = await requestBody(history);
    expect(await requestBody(withChapters(history))).toBe(plain);
    expect(plain).toContain('Compare the prices of the two plans');
    expect(plain).not.toContain('Prices');
    const compaction: Compaction = { at: 1, turns: 1, trimmed: ALL_PARTS, before: 0, after: 0, summary: 'They logged in.' };
    const compacted = withCompaction(history, 4, compaction);
    expect(await requestBody(withChapters(compacted))).toBe(await requestBody(compacted));
  });

  it('nor what history.read gives it of a saved conversation', () => {
    const history = conversation();
    const pinned = withChapters(history);
    expect(turnsText(pinned, savedTurns(pinned))).toBe(turnsText(history, savedTurns(history)));
    // Nor the transcript a compaction summarizes.
    expect(transcriptOf({ history: pinned })).toBe(transcriptOf({ history }));
  });
});
