// A dictated chunk sent as dictation sends it: to the audio model alone, or with Compare transcriptions
// on (voice/compare), to the second model too, the background composing the sentence where they differ
// (voice/protocol VOICE_COMPOSE). For the chat, the offscreen document and Settings → Voice → Test.
import { sendRuntime } from '../core/runtime';
import type { ProviderConfig } from '../storage/settings';
import { compareChunk, type CompareReport } from './compare';
import { VOICE_COMPOSE, type DictationCompare } from './protocol';
import { transcribe, type TranscribeOptions } from './transcribe';

// The background's composition: the sentence, or an error with why not. Not abortable: compareChunk
// stops waiting for it once it is late, and the background gives its request up then too.
export const composeRemote = (c: DictationCompare, conversationId?: string) => async (main: string, second: string): Promise<string> => {
  const reply = await sendRuntime({
    type: VOICE_COMPOSE,
    main,
    second,
    ...(c.chatProviderId && { providerId: c.chatProviderId }),
    ...(c.chatModel && { model: c.chatModel }),
    ...(conversationId && { conversationId }),
  });
  if (!reply) throw new Error('Nothing answered the request to compose.');
  if ('error' in reply) throw new Error(reply.error);
  return reply.text;
};

// A model that loops on a held vowel ("conceptoooo…" to its token limit): a letter more than three
// times in a row is cut to three. No word in any language repeats a letter that often.
export const capRepeats = (s: string): string => s.replace(/(\p{L})\1{3,}/gu, '$1$1$1');

const transcribeCapped = (p: ProviderConfig, audio: Blob, o: TranscribeOptions, signal: AbortSignal) =>
  transcribe(p, audio, o, signal).then(capRepeats);

export async function dictationChunk(p: ProviderConfig, audio: Blob, o: TranscribeOptions, compare: DictationCompare | undefined, signal: AbortSignal): Promise<CompareReport> {
  if (!compare) {
    const start = performance.now();
    const text = capRepeats(await transcribe(p, audio, o, signal));
    return { main: text, text, ms: { main: Math.round(performance.now() - start) } };
  }
  return compareChunk({
    main: (s) => transcribeCapped(p, audio, o, s),
    second: (s) => transcribeCapped(p, audio, { ...o, model: compare.model }, s),
    compose: composeRemote(compare, o.conversationId),
  }, signal);
}
