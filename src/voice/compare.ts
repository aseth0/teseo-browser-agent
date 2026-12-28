// Compare transcriptions (experimental, dictation only; Settings → Voice): each chunk transcribed by the
// main model and by a second one in parallel. Where the two agree once case, accents, punctuation and
// spacing are set aside, the main one's text goes and nothing else is asked. Where they differ, the chat
// model composes the sentence (voice/compose), within COMPOSE_MS, unless they share no word (silence or
// noise, which both invent text for), and keeps it only if it is made of their words. Every failure of the extra steps falls
// back to the main model's text: the second model failing or late, the composition failing, late or empty.
// Only the main model failing fails the chunk, as it does without this.
import { errorText } from '../core/errors';
import { text } from '../core/model-texts';
import type { ChatRequest } from '../core/types';
import { collapseSpaces } from '../core/util';

// How long the composition may take; and how long, once the main text is in, the second may still take.
export const COMPOSE_MS = 4000;
export const SECOND_GRACE_MS = 4000;

// The text as compared: lower case, without accents, punctuation or symbols, one space between words.
export const normalizeTranscript = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const transcriptsAgree = (a: string, b: string): boolean => normalizeTranscript(a) === normalizeTranscript(b);

const wordsOf = (s: string): string[] => normalizeTranscript(s).split(' ').filter(Boolean);
// Two transcriptions without a word in common: no speech both heard alike (silence or noise, where
// Whisper-style models invent text), nothing a composition could settle.
export const shareAWord = (a: string, b: string): boolean => {
  const of = new Set(wordsOf(b));
  return wordsOf(a).some((w) => of.has(w));
};
// The share of a composed text's words that some transcription has, at least this: below it, the model
// translated or added words of its own, and the main text goes instead.
export const FROM_TRANSCRIPTIONS = 0.8;
export function fromTranscriptions(composed: string, main: string, second: string): boolean {
  const words = wordsOf(composed);
  const heard = new Set([...wordsOf(main), ...wordsOf(second)]);
  return words.length > 0 && words.filter((w) => heard.has(w)).length / words.length >= FROM_TRANSCRIPTIONS;
}

// Room for the sentence: about a token for every two characters of the longer one, and a margin; at most 512.
export const composeMaxTokens = (a: string, b: string): number => Math.min(512, Math.ceil(Math.max(a.length, b.length) / 2) + 32);

// The composition's request: no tools, no history, the two transcriptions one a line, the main first.
export function composeRequest(model: string, main: string, second: string, conversationId?: string): ChatRequest {
  return {
    model,
    system: text('voice.compose'),
    messages: [{ role: 'user', parts: [{ type: 'text', text: `${collapseSpaces(main)}\n${collapseSpaces(second)}` }] }],
    maxTokens: composeMaxTokens(main, second),
    ...(conversationId && { conversationId }),
  };
}

// The model's answer as the sentence: trimmed, without quotes around it.
export function composedText(reply: string): string {
  const t = reply.trim();
  const quoted = /^(["'“«])([\s\S]*)(["'”»])$/.exec(t);
  return (quoted ? quoted[2]! : t).trim();
}

// What happened to one chunk (Settings → Voice → Test shows it): the two texts, whether they agreed,
// the composed one, why a step was skipped, the text that went and how long each step took (ms).
export interface CompareReport {
  main: string;
  second?: string;
  secondError?: string;
  agreed?: boolean;
  unrelated?: boolean; // differing without a word in common: not composed
  composed?: string;
  composeError?: string;
  text: string;
  ms: { main: number; second?: number; compose?: number };
}

export interface CompareDeps {
  main: (signal: AbortSignal) => Promise<string>;
  second: (signal: AbortSignal) => Promise<string>;
  compose: (main: string, second: string, signal: AbortSignal) => Promise<string>;
  now?: () => number;
  composeMs?: number;
  secondGraceMs?: number;
}

class Late extends Error {}
// The promise, or a Late error once `ms` have passed (the controller aborted then).
function within<T>(p: Promise<T>, ms: number, controller: AbortController, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Late(`${what} took longer than ${ms / 1000} s`));
    }, ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

export async function compareChunk(d: CompareDeps, signal: AbortSignal): Promise<CompareReport> {
  const now = d.now ?? (() => performance.now());
  const start = now();
  const secondCtl = new AbortController();
  const off = () => secondCtl.abort();
  signal.addEventListener('abort', off, { once: true });
  try {
    let secondMs: number | undefined;
    const second = d.second(AbortSignal.any([signal, secondCtl.signal])).then(
      (t) => ((secondMs = now() - start), { text: t.trim() }),
      (e: unknown) => ((secondMs = now() - start), { error: errorText(e) }),
    );
    // The main one failing fails the chunk, as without this; the second is dropped then.
    const main = (await d.main(signal).catch((e: unknown) => {
      secondCtl.abort();
      throw e;
    })).trim();
    const mainMs = now() - start;
    const got = await within(second, d.secondGraceMs ?? SECOND_GRACE_MS, secondCtl, 'The second model').catch((e: unknown) => ({ error: errorText(e) }));
    const ms = { main: Math.round(mainMs), ...(secondMs !== undefined && { second: Math.round(secondMs) }) };
    if ('error' in got) return { main, secondError: got.error, text: main, ms };
    const base = { main, second: got.text, ms };
    // Nothing to compose from one side alone: the main one's text, as it is.
    if (!main || !got.text) return { ...base, agreed: main === got.text, text: main };
    if (transcriptsAgree(main, got.text)) return { ...base, agreed: true, text: main };
    if (!shareAWord(main, got.text)) return { ...base, agreed: false, unrelated: true, text: main };
    const composeStart = now();
    const composeCtl = new AbortController();
    const composing = d.compose(main, got.text, AbortSignal.any([signal, composeCtl.signal]));
    try {
      const composed = composedText(await within(composing, d.composeMs ?? COMPOSE_MS, composeCtl, 'Composing'));
      const done = { ...base, agreed: false, ms: { ...ms, compose: Math.round(now() - composeStart) } };
      if (!composed) return { ...done, composeError: 'The model returned no text.', text: main };
      if (!fromTranscriptions(composed, main, got.text)) return { ...done, composed, composeError: 'It used words neither transcription had (translated or added): not used.', text: main };
      return { ...done, composed, text: composed };
    } catch (e) {
      if (signal.aborted) throw e;
      return { ...base, agreed: false, composeError: errorText(e), text: main, ms: { ...ms, compose: Math.round(now() - composeStart) } };
    }
  } finally {
    signal.removeEventListener('abort', off);
  }
}
