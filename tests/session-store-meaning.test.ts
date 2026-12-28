import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
// The session's vectors in memory (the database is IndexedDB's), the provider's answers by meaning: a text
// about getting money back points one way, any other another.
const stored = new Map<string, Float32Array>();
vi.mock('../src/session-store/vectors', () => ({
  sessionVectors: async (t: { model: string }, hashes: string[]) => new Map(hashes.flatMap((h) => (stored.has(`${t.model}|${h}`) ? [[h, stored.get(`${t.model}|${h}`)!] as const] : []))),
  saveSessionVectors: async (t: { model: string }, entries: { hash: string; vector: number[] }[]) => entries.forEach((e) => stored.set(`${t.model}|${e.hash}`, Float32Array.from(e.vector))),
}));
const embedded: string[][] = [];
let failing = false;
vi.mock('../src/providers/embeddings', () => ({
  embedTexts: async (_cfg: unknown, _model: string, input: string[]) => {
    if (failing) throw new Error('The embeddings request failed: the server answered 500.');
    embedded.push(input);
    return input.map((s) => (/money back|refunded/i.test(s) ? [0, 1, 0] : [0, 0, 1]));
  },
}));
vi.mock('../src/page/access', () => ({ hasAccess: async () => true }));
vi.mock('../src/word-blacklist/store', () => ({ loadBlacklist: async () => undefined }));

const { indexSessionParts, sessionMeaningTarget } = await import('../src/session-store/meaning');
const { pickSessionParts, referencedParts, sessionAttachItems } = await import('../src/session-store/attach');
const { searchItems } = await import('../src/session-store/read');
const { sessionPartsOf } = await import('../src/core/sources');
const { stepAttachItems } = await import('../src/context/step-attach');
const { setMeaningOff } = await import('../src/context/meaning-off');
type Message = import('../src/core/types').Message;
type Settings = import('../src/storage/settings-types').Settings;

const SEMANTIC = { providers: [{ id: 'emb', name: 'Embeddings', baseURL: 'https://embed.example.com/v1', apiKey: '', defaultModel: 'chat' }], memory: { semantic: { enabled: true, providerId: 'emb', model: 'embed-1' } } };
const ON = { ...SEMANTIC, sessionStore: { enabled: true, meaning: true } } as unknown as Settings;
const WORDS_ONLY = { ...SEMANTIC, sessionStore: { enabled: true } } as unknown as Settings;
const STORE = { wholeFor: 2, minChars: 400 };

const user = (t: string): Message => ({ role: 'user', parts: [{ type: 'text', text: t }] });
const call = (id: string, name = 'web.read', args: unknown = { url: 'https://example.com/pricing' }): Message => ({ role: 'assistant', parts: [{ type: 'tool_call', id, name, args }] });
const result = (id: string, content: string): Message => ({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content }] });
const said = (t: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text: t }] });
const filler = (topic: string) => Array.from({ length: 8 }, (_, i) => `${topic} note ${i + 1}: general remarks about the service, its history and its team.`).join(' ');
const PAGE = [
  `Pricing. The Basic plan costs 10 euros a month and includes five projects. ${filler('basic')}`,
  `Refunds. Annual subscriptions are refunded within 30 days of purchase, monthly ones are not. ${filler('refund')}`,
  `Limits. The API allows 600 requests per minute per key. ${filler('limits')}`,
].join('\n\n');
// The page read two turns before: by this message it goes as its reference.
const history = (asked: string) => [user('read the pricing page'), call('c1'), result('c1', PAGE), said('Read it.'), user('thanks'), said('You are welcome.'), user(asked)];
const ASKED = 'can I get my money back?';

const docsOf = (messages: Message[]) => referencedParts(messages, STORE, undefined).parts.map((p) => ({ key: p.key, text: p.chunk.text }));
const target = () => sessionMeaningTarget(ON)!;

beforeEach(() => {
  storage.reset();
  stored.clear();
  embedded.length = 0;
  failing = false;
});

describe('session store: by meaning', () => {
  it('runs only switched on, with Memory’s Semantic search set up', () => {
    expect(sessionMeaningTarget(ON)).toMatchObject({ model: 'embed-1', threshold: 55 });
    expect(sessionMeaningTarget(WORDS_ONLY)).toBeUndefined();
    expect(sessionMeaningTarget({ ...ON, memory: {} } as unknown as Settings)).toBeUndefined();
  });

  it('embeds each part once, in batches, and nothing again', async () => {
    const docs = docsOf(history(ASKED));
    expect(docs.length).toBeGreaterThan(1);
    expect(await indexSessionParts(target(), docs, 'conv')).toBe(docs.length);
    expect(embedded.flat()).toHaveLength(docs.length);
    expect(await indexSessionParts(target(), docs, 'conv')).toBe(0);
    expect(embedded).toHaveLength(1);
  });

  it('attaches with your message a part its words miss but its meaning matches, in a block that says so', async () => {
    const messages = history(ASKED);
    // Nothing embedded yet: nothing by meaning, and the parts go to be embedded.
    expect((await sessionAttachItems('message', [ASKED], messages, ON, [], undefined, { match: true })).items).toEqual([]);
    await vi.waitFor(() => expect(embedded.length).toBeGreaterThan(0));
    await vi.waitFor(async () => expect((await sessionAttachItems('message', [ASKED], messages, ON, [], undefined, { match: true })).items).toHaveLength(1));
    const { items } = await sessionAttachItems('message', [ASKED], messages, ON, [], undefined, { match: true });
    expect(items[0]!.text).toMatch(/^<session attached="automatically" reason="they are close in meaning to the user's message">/);
    expect(items[0]!.text).toContain('matched by their meaning, not their words');
    expect(items[0]!.text).toContain('Annual subscriptions are refunded');
    expect(sessionPartsOf(items[0]!.source)!.parts).toEqual([expect.objectContaining({ id: 's1', meaning: 100, byMeaning: true })]);
  });

  it('keeps parts its words match in the words’ block, ranked with those by meaning', async () => {
    const asked = 'can I get my money back, and how many API requests per minute?';
    const messages = history(asked);
    await indexSessionParts(target(), docsOf(messages), undefined);
    const { items } = await sessionAttachItems('message', [asked], messages, ON, [], undefined, { match: true });
    expect(items.map((i) => /reason="([^"]+)"/.exec(i.text)![1])).toEqual(["they match the user's message", "they are close in meaning to the user's message"]);
  });

  it('goes by words only switched off, without the conversation’s leave, between steps, or when the provider fails', async () => {
    const messages = history(ASKED);
    await indexSessionParts(target(), docsOf(messages), undefined);
    embedded.length = 0;
    expect((await sessionAttachItems('message', [ASKED], messages, WORDS_ONLY, [], undefined, { match: true })).items).toEqual([]);
    expect((await sessionAttachItems('message', [ASKED], messages, ON, [], undefined)).items).toEqual([]);
    expect((await sessionAttachItems('step', [ASKED], messages, ON, [], undefined, { match: false })).items).toEqual([]);
    expect(embedded).toEqual([]);
    failing = true;
    const out = await sessionAttachItems('message', [ASKED, 'requests per minute'], messages, ON, [], undefined, { match: true });
    expect(out.failed).toBe(true);
    expect(out.items).toHaveLength(1); // its words still match one
    expect(out.items[0]!.text).toContain("reason=\"they match the user's message\"");
  });

  it('embeds the parts between steps only when the conversation may', async () => {
    const turn = [user('read it'), call('c1'), result('c1', PAGE), call('c2', 'browser.find', { query: 'x' }), result('c2', 'none'), call('c3', 'browser.find', { query: 'y' }), result('c3', 'none')];
    await new Promise((r) => setTimeout(r, 50)); // an earlier test's background run ends
    embedded.length = 0;
    stored.clear();
    await setMeaningOff('conv', true);
    await stepAttachItems('', turn, ON, [], [], 'conv');
    await new Promise((r) => setTimeout(r, 20));
    expect(embedded).toEqual([]);
    await setMeaningOff('conv', false);
    await stepAttachItems('', turn, ON, [], [], 'conv');
    await vi.waitFor(() => expect(embedded.length).toBeGreaterThan(0));
  });

  it('session.search finds by meaning too, fused with what its words find', () => {
    const messages = history(ASKED);
    const picks = pickSessionParts(messages, STORE, { threshold: 0, max: 9 }, ['refund'], undefined);
    const refund = picks.find((p) => p.chunk.text.includes('refunded'))!;
    const items = [{ item: refund.item, whole: PAGE }];
    expect(searchItems(items, 'money back')).toBe('Nothing kept in this session matches "money back".');
    const found = searchItems(items, 'money back', new Map([[refund.key, 0.9]]));
    expect(found).toContain('Annual subscriptions are refunded');
    expect(found).toContain(`part ${refund.part} of`);
  });
});
