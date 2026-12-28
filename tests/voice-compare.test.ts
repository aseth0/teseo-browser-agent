import { describe, expect, it, vi } from 'vitest';
import type { ProviderConfig, Settings } from '../src/storage/settings';
import { setTextOverrides, TEXT_DEFS } from '../src/core/model-texts';
import type { ChatEvent, ChatRequest } from '../src/core/types';
import { compareChunk, composedText, composeMaxTokens, composeRequest, fromTranscriptions, normalizeTranscript, shareAWord, transcriptsAgree, type CompareDeps } from '../src/voice/compare';
import { compareModelOf, voiceTarget } from '../src/voice/settings';

// Compare transcriptions (experimental dictation mode): the agreement check, every fallback to the main
// model's text, and the composition's request.

describe('agreement', () => {
  it('sets aside case, accents, punctuation and spacing', () => {
    expect(normalizeTranscript('  ¿Qué  tal, Ana?  ')).toBe('que tal ana');
    expect(transcriptsAgree('Hola, ¿qué tal?', 'hola que tal')).toBe(true);
    expect(transcriptsAgree('Déjà vu!', 'deja   vu')).toBe(true);
    expect(transcriptsAgree('The cat sat.', 'The hat sat.')).toBe(false);
    expect(transcriptsAgree('send it', 'sent it')).toBe(false);
  });
  it('tells transcriptions with no word in common', () => {
    expect(shareAWord('Gracias.', 'Subtítulos por la comunidad')).toBe(false);
    expect(shareAWord('El gato se sentó', 'el pato se sento')).toBe(true);
  });
  it('keeps a composition made of the transcriptions\' words only', () => {
    expect(fromTranscriptions('El gato se sentó.', 'El gato se sentó', 'el pato se sento')).toBe(true);
    expect(fromTranscriptions('The cat sat down.', 'El gato se sentó', 'el pato se sento')).toBe(false);
    expect(fromTranscriptions('El gato se sentó en la alfombra roja.', 'El gato se sentó', 'el pato se sento')).toBe(false);
    expect(fromTranscriptions('', 'a', 'b')).toBe(false);
  });
});

describe('the second model setting', () => {
  const provider: ProviderConfig = { id: 'p1', name: 'Example', baseURL: 'https://api.example.test/v1', apiKey: '', defaultModel: '' };
  const settings = (voice: Settings['voice']): Settings => ({ providers: [provider], systemPrompt: '', voice });
  it('is off unless turned on with a model other than the main one', () => {
    expect(compareModelOf({}, 'stt-a')).toBeUndefined();
    expect(compareModelOf({ compareModel: 'stt-b' }, 'stt-a')).toBeUndefined();
    expect(compareModelOf({ compare: true }, 'stt-a')).toBeUndefined();
    expect(compareModelOf({ compare: true, compareModel: ' stt-a ' }, 'stt-a')).toBeUndefined();
    expect(compareModelOf({ compare: true, compareModel: 42 }, 'stt-a')).toBeUndefined();
    expect(compareModelOf({ compare: true, compareModel: ' stt-b ' }, 'stt-a')).toBe('stt-b');
    expect(voiceTarget(settings({ providerId: 'p1', model: 'stt-a', compare: true, compareModel: 'stt-b' })).compareModel).toBe('stt-b');
    expect(voiceTarget(settings({ providerId: 'p1', model: 'stt-a' }))).not.toHaveProperty('compareModel');
  });
});

describe('the composition request', () => {
  it('has the system text, the two transcriptions one a line, no tools and a small max', () => {
    setTextOverrides(undefined);
    const r: ChatRequest = composeRequest('chat-model', 'the cat\nsat', 'the hat sat', 'c1');
    expect(r.model).toBe('chat-model');
    expect(r.system).toBe(TEXT_DEFS['voice.compose'].text);
    expect(r.messages).toEqual([{ role: 'user', parts: [{ type: 'text', text: 'the cat sat\nthe hat sat' }] }]);
    expect(r.tools).toBeUndefined();
    expect(r.maxTokens).toBe(composeMaxTokens('the cat\nsat', 'the hat sat'));
    expect(r.conversationId).toBe('c1');
    expect(composeRequest('m', 'a', 'b')).not.toHaveProperty('conversationId');
  });
  it('sizes the max tokens to the chunk, at most 512', () => {
    expect(composeMaxTokens('abcd', 'ab')).toBe(34);
    expect(composeMaxTokens('x'.repeat(5000), '')).toBe(512);
  });
  it('takes the reply as the sentence, without quotes around it', () => {
    expect(composedText('  "The cat sat."  ')).toBe('The cat sat.');
    expect(composedText('«Hola»')).toBe('Hola');
    expect(composedText('It is "fine" now')).toBe('It is "fine" now');
    expect(composedText('  ')).toBe('');
  });
});

describe('a compared chunk', () => {
  const deps = (o: Partial<CompareDeps>): CompareDeps => ({
    main: () => Promise.resolve('The cat sat.'),
    second: () => Promise.resolve('the cat sat'),
    compose: vi.fn(() => Promise.resolve('never')),
    ...o,
  });
  const live = () => new AbortController().signal;

  it('uses the main text and composes nothing when they agree', async () => {
    const d = deps({});
    const r = await compareChunk(d, live());
    expect(r).toMatchObject({ main: 'The cat sat.', second: 'the cat sat', agreed: true, text: 'The cat sat.' });
    expect(d.compose).not.toHaveBeenCalled();
  });
  it('composes where they differ, main first', async () => {
    const compose = vi.fn(() => Promise.resolve('"The cat sat."'));
    const r = await compareChunk(deps({ second: () => Promise.resolve('The hat sat.'), compose }), live());
    expect(compose).toHaveBeenCalledWith('The cat sat.', 'The hat sat.', expect.any(AbortSignal));
    expect(r).toMatchObject({ agreed: false, composed: 'The cat sat.', text: 'The cat sat.' });
    expect(r.ms.compose).toBeTypeOf('number');
  });
  it('falls back to the main text when the second model fails', async () => {
    const d = deps({ second: () => Promise.reject(new Error('404 no such model')) });
    const r = await compareChunk(d, live());
    expect(r).toMatchObject({ text: 'The cat sat.', secondError: expect.stringContaining('no such model') });
    expect(d.compose).not.toHaveBeenCalled();
  });
  it('falls back to the main text when the second model is late, and drops it', async () => {
    let dropped = false;
    const second = (s: AbortSignal) => new Promise<string>((_, reject) => s.addEventListener('abort', () => ((dropped = true), reject(new Error('aborted')))));
    const r = await compareChunk(deps({ second, secondGraceMs: 10 }), live());
    expect(r).toMatchObject({ text: 'The cat sat.', secondError: expect.stringContaining('longer than') });
    expect(dropped).toBe(true);
  });
  it('falls back to the main text when composing fails', async () => {
    const r = await compareChunk(deps({ second: () => Promise.resolve('The hat sat.'), compose: () => Promise.reject(new Error('429 busy')) }), live());
    expect(r).toMatchObject({ agreed: false, text: 'The cat sat.', composeError: expect.stringContaining('busy') });
    expect(r).not.toHaveProperty('composed');
  });
  it('falls back to the main text when composing times out, and aborts it', async () => {
    let aborted = false;
    const compose = (_a: string, _b: string, s: AbortSignal) => new Promise<string>(() => s.addEventListener('abort', () => (aborted = true)));
    const r = await compareChunk(deps({ second: () => Promise.resolve('The hat sat.'), compose, composeMs: 10 }), live());
    expect(r).toMatchObject({ text: 'The cat sat.', composeError: expect.stringContaining('longer than') });
    expect(aborted).toBe(true);
  });
  it('falls back to the main text when the composition translates or adds words', async () => {
    const r = await compareChunk(deps({ main: () => Promise.resolve('El gato se sentó.'), second: () => Promise.resolve('El pato se sentó.'), compose: () => Promise.resolve('The cat sat down.') }), live());
    expect(r).toMatchObject({ composed: 'The cat sat down.', text: 'El gato se sentó.', composeError: expect.stringContaining('neither transcription') });
  });
  it('composes nothing when the two share no word (silence or noise)', async () => {
    const d = deps({ main: () => Promise.resolve('Gracias.'), second: () => Promise.resolve('Subtítulos por la comunidad.') });
    expect(await compareChunk(d, live())).toMatchObject({ unrelated: true, agreed: false, text: 'Gracias.' });
    expect(d.compose).not.toHaveBeenCalled();
  });
  it('falls back to the main text when the model composes nothing', async () => {
    const r = await compareChunk(deps({ second: () => Promise.resolve('The hat sat.'), compose: () => Promise.resolve(' "" ') }), live());
    expect(r).toMatchObject({ text: 'The cat sat.', composeError: 'The model returned no text.' });
  });
  it('composes nothing when one side gave no text', async () => {
    const d = deps({ second: () => Promise.resolve('') });
    expect(await compareChunk(d, live())).toMatchObject({ text: 'The cat sat.', agreed: false });
    const e = deps({ main: () => Promise.resolve(' ') });
    expect(await compareChunk(e, live())).toMatchObject({ text: '' });
    expect(d.compose).not.toHaveBeenCalled();
    expect(e.compose).not.toHaveBeenCalled();
  });
  it('fails as before when the main model fails, dropping the second', async () => {
    let dropped = false;
    const second = (s: AbortSignal) => new Promise<string>((_, reject) => s.addEventListener('abort', () => ((dropped = true), reject(new Error('aborted')))));
    await expect(compareChunk(deps({ main: () => Promise.reject(new Error('500 down')), second }), live())).rejects.toThrow('down');
    expect(dropped).toBe(true);
  });
});

// The background's side: the chat's model, else the default one; one request; the reply as the sentence.
const chatRequests: ChatRequest[] = [];
let replyChunks: ChatEvent[] = [];
const providers: ProviderConfig[] = [
  { id: 'p1', name: 'One', baseURL: 'https://one.example.test/v1', apiKey: '', defaultModel: 'default-chat' },
  { id: 'p2', name: 'Two', baseURL: 'https://two.example.test/v1', apiKey: '', defaultModel: 'other' },
];
vi.mock('../src/background/settings', () => ({ settingsNow: () => Promise.resolve({ providers, systemPrompt: '', activeProviderId: 'p1' }) }));
vi.mock('../src/providers/provider-access', () => ({
  unreachable: () => Promise.resolve(undefined),
  gatedProvider: () =>
    Promise.resolve({
      listModels: () => Promise.resolve([]),
      async *chat(req: ChatRequest) {
        chatRequests.push(req);
        yield* replyChunks;
      },
    }),
}));
const { composeTranscriptions } = await import('../src/background/voice-compose');

describe('composing in the background', () => {
  it("asks the chat's model, else the default one, and answers the sentence", async () => {
    replyChunks = [{ type: 'reasoning-delta', text: 'hmm' }, { type: 'text-delta', text: 'The cat ' }, { type: 'text-delta', text: 'sat.' }];
    chatRequests.length = 0;
    expect(await composeTranscriptions({ type: 'browser-agent:voice-compose', main: 'The cat sat.', second: 'The hat sat.', providerId: 'p2', model: 'chat-two' })).toEqual({ text: 'The cat sat.' });
    expect(chatRequests[0]!.model).toBe('chat-two');
    await composeTranscriptions({ type: 'browser-agent:voice-compose', main: 'a', second: 'b' });
    expect(chatRequests[1]!.model).toBe('default-chat');
    expect(chatRequests[1]!.tools).toBeUndefined();
  });
  it('says why when there is nothing to compose or no text came', async () => {
    expect(await composeTranscriptions({ type: 'browser-agent:voice-compose', main: 'a', second: ' ' })).toEqual({ error: 'Nothing to compose.' });
    replyChunks = [];
    expect(await composeTranscriptions({ type: 'browser-agent:voice-compose', main: 'a', second: 'b' })).toEqual({ error: 'The model returned no text.' });
  });
});

// Settings → Voice → Test: what the server says of silence (Whisper's no_speech_prob), or why nothing.
describe('the silence probability', async () => {
  const { silenceProbability, silenceProbabilityOf } = await import('../src/voice/transcribe');
  const provider: ProviderConfig = { id: 'p1', name: 'Example', baseURL: 'https://api.example.test/v1', apiKey: '', defaultModel: '' };
  it('reads the lowest and highest of the segments', () => {
    expect(silenceProbabilityOf(JSON.stringify({ text: 'hi', segments: [{ no_speech_prob: 0.1 }, { no_speech_prob: 0.9 }, { no_speech_prob: 'x' }] }))).toEqual({ min: 0.1, max: 0.9, segments: 2 });
  });
  it('says why there is none', () => {
    expect(silenceProbabilityOf('plain text')).toEqual({ none: 'format' });
    expect(silenceProbabilityOf(JSON.stringify({ text: '', segments: [] }))).toEqual({ none: 'empty' });
    expect(silenceProbabilityOf(JSON.stringify({ text: 'Hello there', segments: [] }))).toEqual({ none: 'field' });
    expect(silenceProbabilityOf(JSON.stringify({ text: 'hi', segments: [{ start: 0, end: 1, text: 'hi' }] }))).toEqual({ none: 'field' });
    expect(silenceProbabilityOf(JSON.stringify({ text: 'hi' }))).toEqual({ none: 'field' });
  });
  it('asks for verbose_json, and takes a refusal of it as no format', async () => {
    let format: FormDataEntryValue | null = null;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => ((format = (init.body as FormData).get('response_format')), new Response('bad format', { status: 400 }))));
    expect(await silenceProbability(provider, new Blob(['a']), { model: 'stt-a' })).toEqual({ none: 'format' });
    expect(format).toBe('verbose_json');
    vi.unstubAllGlobals();
  });
});

describe('capRepeats', () => {
  it('cuts a letter held more than three times to three', async () => {
    const { capRepeats } = await import('../src/voice/compose');
    expect(capRepeats(`A proof of concept${'o'.repeat(500)}`)).toBe('A proof of conceptooo');
    expect(capRepeats('Grrrr, ¡nooooo!')).toBe('Grrr, ¡nooo!');
    expect(capRepeats('keep 10000, www.example.com and wait...... ok')).toBe('keep 10000, www.example.com and wait...... ok');
    expect(capRepeats('Esto es una prueba')).toBe('Esto es una prueba');
  });
});
