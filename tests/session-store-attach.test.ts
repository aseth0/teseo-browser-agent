import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', async () => (await import('./fakes/browser')).emptyBrowser());
const { requestView } = await import('../src/context/request-view');
const { pickSessionParts, sessionAttachItems, sessionPartsItems, stepQueries, STEP_TEXT_CHARS } = await import('../src/session-store/attach');
const { sessionAttachOf } = await import('../src/session-store/attach-settings');
const { withoutExpiredParts } = await import('../src/session-store/attach-view');
const { stepAttachItems } = await import('../src/context/step-attach');
const { sessionPartsOf, sessionPartsSource } = await import('../src/core/sources');
const { autoInjectOn } = await import('../src/context/auto-inject');
const { stripMarks } = await import('../src/core/model-texts');
const { clearKept } = await import('../src/core/kept-results');
type Message = import('../src/core/types').Message;
type Settings = import('../src/storage/settings-types').Settings;
type ContextItem = import('../src/core/messages').ContextItem;

afterEach(() => clearKept());

const ON = { providers: [], sessionStore: { enabled: true } } as unknown as Settings;
const STORE = { wholeFor: 2, minChars: 400 };
const ATTACH = { threshold: 50, max: 3 };

const user = (t: string): Message => ({ role: 'user', parts: [{ type: 'text', text: t }] });
const call = (id: string, name = 'web.read', args: unknown = { url: 'https://example.com/pricing' }, said?: string): Message => ({
  role: 'assistant',
  parts: [...(said ? [{ type: 'text' as const, text: said }] : []), { type: 'tool_call', id, name, args }],
});
const result = (id: string, content: string): Message => ({ role: 'tool', parts: [{ type: 'tool_result', toolCallId: id, content }] });
const filler = (topic: string, n: number) => Array.from({ length: n }, (_, i) => `${topic} note ${i + 1}: general remarks about the service, its history and its team.`).join(' ');

// A page of paragraphs: each topic in parts of its own.
const PAGE = [
  `Pricing. The Basic plan costs 10 euros a month and includes five projects. ${filler('basic', 8)}`,
  `Refunds. Annual subscriptions are refunded within 30 days of purchase, monthly ones are not. ${filler('refund', 8)}`,
  `Support. The Pro plan includes priority support by phone, answered within four hours on weekdays. ${filler('support', 8)}`,
  `Limits. The API allows 600 requests per minute per key; beyond that it answers 429. ${filler('limits', 8)}`,
].join('\n\n');

// A turn where the page is read, then two more steps: by the third request it goes as its reference.
const turn = (said = 'Now checking the other page') => [
  user('compare the plans'),
  call('c1'), result('c1', PAGE),
  call('c2', 'browser.find', { query: 'x' }), result('c2', 'found nothing'),
  call('c3', 'web.search', { query: 'refund policy annual subscription' }, said), result('c3', 'no results'),
];

const partsOf = (item: ContextItem | undefined) => sessionPartsOf(item?.source)?.parts ?? [];

describe('session store: parts attached on their own', () => {
  it('attaches nothing while the item still goes whole', () => {
    const early = turn().slice(0, 5);
    expect(pickSessionParts(early, STORE, ATTACH, ['refund policy annual subscription'], undefined)).toEqual([]);
  });

  it("matches each source of the query on its own: a call's arguments, not diluted by a long reply", () => {
    const long = `${'I will now look at many other things on other pages. '.repeat(20)}`;
    const history = turn(long);
    const queries = stepQueries(long, history);
    expect(queries).toEqual(['compare the plans', long.slice(-STEP_TEXT_CHARS), 'refund policy annual subscription']);
    const picks = pickSessionParts(history, STORE, ATTACH, queries, undefined);
    expect(picks[0]!.item.id).toBe('s1');
    expect(stripMarks(picks[0]!.chunk.text)).toContain('Annual subscriptions are refunded');
    // The same words in one long query match much less.
    const joined = pickSessionParts(history, STORE, { ...ATTACH, threshold: 0 }, [queries.join(' ')], undefined);
    expect(joined[0]!.match).toBeLessThan(picks[0]!.match);
  });

  it('writes the parts as excerpts with their heads, in untrusted blocks, and records which', () => {
    const picks = pickSessionParts(turn(), STORE, ATTACH, ['refund policy annual subscription'], undefined);
    const [item] = sessionPartsItems(picks, 'step');
    expect(item!.kind).toBe('tool');
    expect(item!.text).toMatch(/^<session attached="automatically" reason="they match what you wrote and called in your last step">\n<untrusted_tool_result tool="s1 · web__read">\n\[s1 · web__read\(url="https:\/\/example.com\/pricing"\) · part \d+ of \d+ · lines \d+–\d+ of \d+\]\n/);
    expect(item!.text).toContain('These are excerpts of references kept for this session, matched by their words');
    expect(partsOf(item)[0]).toMatchObject({ id: 's1', part: picks[0]!.part, parts: picks[0]!.parts, match: Math.round(picks[0]!.match * 100) });
    expect(sessionPartsItems(picks, 'message')[0]!.text).toContain(`reason="they match the user's message"`);
    expect(sessionPartsItems([], 'step')).toEqual([]);
  });

  it('keeps to the match needed and to the maximum', () => {
    const queries = ['refund annual subscriptions', 'priority support phone', 'API requests per minute', 'Basic plan euros projects'];
    expect(pickSessionParts(turn(), STORE, { threshold: 50, max: 2 }, queries, undefined)).toHaveLength(2);
    expect(pickSessionParts(turn(), STORE, { threshold: 100, max: 3 }, ['refund weather tomorrow sunny'], undefined)).toEqual([]);
  });

  it('never attaches what the request already carries, nor a part twice in a turn', () => {
    const q = ['refund policy annual subscription'];
    const [pick] = pickSessionParts(turn(), STORE, ATTACH, q, undefined);
    // Attached after the last step: not again in this turn.
    const item = sessionPartsItems([pick!], 'step')[0]!;
    const history = turn();
    const last = history.at(-1)!.parts[0] as Extract<Message['parts'][number], { type: 'tool_result' }>;
    history[history.length - 1] = { role: 'tool', parts: [{ ...last, content: `${last.content}\n\n${item.text}`, attached: [{ kind: item.kind, text: item.text, source: item.source }] }] };
    const next = [...history, call('c4', 'web.search', { query: 'refund policy annual subscription' }), result('c4', 'no results')];
    expect(pickSessionParts(next, STORE, ATTACH, q, undefined).map((p) => p.part)).not.toContain(pick!.part);
    // Read with session.read, in a later turn: carried, so not attached.
    const read = [...turn(), { role: 'assistant' as const, parts: [{ type: 'text' as const, text: 'done' }] }, user('and refunds?'), call('r1', 'session.read', { id: 's1' }), result('r1', pick!.chunk.body)];
    expect(pickSessionParts(read, STORE, ATTACH, q, undefined).map((p) => p.part)).not.toContain(pick!.part);
  });

  it('leaves out a result a later call with the same arguments superseded', () => {
    const again = [...turn(), call('c9'), result('c9', PAGE.replace('30 days', '14 days')), call('c10', 'browser.find', { query: 'z' }), result('c10', 'none'), call('c11', 'browser.find', { query: 'w' }), result('c11', 'none')];
    const picks = pickSessionParts(again, STORE, ATTACH, ['refund policy annual subscription'], undefined);
    expect(picks.map((p) => p.item.id)).toEqual(['s4']);
    expect(stripMarks(picks[0]!.chunk.text)).toContain('14 days');
  });

  it('goes only with the store on, not left out, and its own switch on', async () => {
    const q = ['refund policy annual subscription'];
    expect((await sessionAttachItems('step', q, turn(), ON, [], undefined)).items).toHaveLength(1);
    expect((await sessionAttachItems('step', q, turn(), ON, ['sessionAuto'], undefined)).items).toEqual([]);
    expect((await sessionAttachItems('step', q, turn(), ON, ['sessionStore'], undefined)).items).toEqual([]);
    expect((await sessionAttachItems('step', q, turn(), { ...ON, sessionStore: { enabled: true, autoAttach: { enabled: false } } } as Settings, [], undefined)).items).toEqual([]);
    expect((await sessionAttachItems('step', q, turn(), { providers: [] } as unknown as Settings, [], undefined)).items).toEqual([]);
    expect(autoInjectOn(ON, 'sessionAuto')).toBe(true);
    expect(sessionAttachOf(undefined)).toEqual({ enabled: true, threshold: 50, max: 3 });
    expect(sessionAttachOf({ autoAttach: { max: 99 } })).toMatchObject({ max: 8 });
  });

  it("matches the step's calls between steps, even when the model wrote nothing", async () => {
    const items = await stepAttachItems('', turn(''), ON, [], []);
    expect(partsOf(items[0])[0]?.id).toBe('s1');
    expect(sessionPartsOf(items[0]?.source)?.origin).toBe('step');
  });
});

describe('session store: attached parts in what is sent', () => {
  const block = '<session>PART</session>';
  const source = sessionPartsSource('step', [{ id: 's1', part: 2, parts: 4, match: 70 }]);
  const withPart: Message = { role: 'tool', parts: [{ type: 'tool_result', toolCallId: 'c3', content: `no results\n\n${block}\n\n<memory>M</memory>`, attached: [{ kind: 'tool', text: block, source }, { kind: 'memory', text: '<memory>M</memory>', source: 'memory-step:1' }] }] };
  const fromMessage: Message = { role: 'user', parts: [{ type: 'text', text: 'and refunds?' }, { type: 'text', text: block, context: 'tool', source: sessionPartsSource('message', [{ id: 's1', part: 2, parts: 4, match: 70 }]) }] };
  const base = [user('go'), call('c3', 'web.search', { query: 'q' }), withPart];

  it('sends them for as many requests as their items, then leaves them out (and only them)', () => {
    const contentAt = (ms: Message[]) => (ms[2]!.parts[0] as { content: string }).content;
    expect(contentAt(withoutExpiredParts([...base, call('c4')], 2))).toContain(block);
    const later = withoutExpiredParts([...base, call('c4'), result('c4', 'ok'), call('c5')], 2);
    expect(contentAt(later)).toBe('no results\n\n<memory>M</memory>');
    expect((later[2]!.parts[0] as { attached?: unknown[] }).attached).toHaveLength(1);
    const msg = withoutExpiredParts([fromMessage, call('c1'), result('c1', 'ok'), call('c2')], 2);
    expect(msg[0]!.parts).toHaveLength(1);
  });

  it('is applied to the request, also with the store off later', () => {
    const history = [...base, call('c4'), result('c4', 'ok'), call('c5'), result('c5', 'ok')];
    for (const settings of [ON, { providers: [] } as unknown as Settings]) {
      const sent = requestView(settings, undefined, history).messages;
      expect(JSON.stringify(sent)).not.toContain('PART');
    }
    expect(history[2]).toBe(withPart); // the history keeps them
  });
});
