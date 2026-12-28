// A compaction's summary (context/compaction), asked by the chat: only the extension's own pages
// may ask, never a page's content script.
import { errorText } from '../core/errors';
import { limit } from '../core/limits';
import { keepLatest } from '../core/truncate';
import { markValue, text } from '../core/model-texts';
import { SUMMARIZE, type SummarizeReply, type SummarizeRequest } from '../core/protocol';
import { onRuntime } from '../core/runtime';
import { isExtensionPage } from '../core/sender';
import { gatedProvider, unreachable } from '../providers/provider-access';
import { settingsNow } from './settings';

// The summary request's system prompt: the instructions it was given after its own rules, marked as
// a tool's value (the model passes them on, and they may come from what it read; those you wrote beside
// Compact now go the same way).
export function summaryRequestSystem(maxWords: number, instructions?: string): string {
  const request = text('compaction.summary_request', { max_words: String(maxWords) });
  const given = instructions?.trim();
  return given ? `${request}\n\n${text('compaction.summary_instructions', { instructions: markValue(given, 'tool') })}` : request;
}

// The transcript at most Settings → Limits' size: past it, its oldest part is left out, but the summary
// an earlier compaction left (`earlier`), which goes first whole: what it holds is nowhere else.
export function summaryTranscript(transcript: string, earlier: string | undefined, max: number): string {
  const head = earlier?.trim() ? `${earlier.trim()}\n` : '';
  const room = max - head.length;
  return room > 0 ? head + keepLatest(transcript, room) : head;
}

// `signal`: the run's, when it is a run that asks (background/run-compact): stopped with it. No time limit of its
// own: a slow model that keeps answering is let finish, as in a turn; the provider gives up one that does not start
// or goes silent (Settings → Limits, modelFirstByte and modelIdle).
export const summarize = async (msg: Omit<SummarizeRequest, 'type'>, signal?: AbortSignal): Promise<SummarizeReply> => {
  const settings = await settingsNow();
  const cfg = settings.providers.find((p) => p.id === msg.providerId);
  if (!cfg) return { error: 'Provider not configured' };
  const blocked = await unreachable(cfg);
  if (blocked) return { error: blocked };
  let summary = '';
  const request = { model: msg.model, system: summaryRequestSystem(msg.maxWords, msg.instructions), messages: [{ role: 'user' as const, parts: [{ type: 'text' as const, text: summaryTranscript(msg.transcript, msg.earlier, limit('summaryText')) }] }], ...(typeof msg.conversationId === 'string' && msg.conversationId && { conversationId: msg.conversationId }) };
  const provider = await gatedProvider(cfg, { sticky: msg.masked });
  for await (const e of provider.chat(request, signal ?? new AbortController().signal)) if (e.type === 'text-delta') summary += e.text;
  return summary.trim() ? { summary: summary.trim() } : { error: 'The model returned no summary.' };
};

export function listenSummarize() {
  onRuntime(SUMMARIZE, (msg, sender) => {
    if (!isExtensionPage(sender)) return;
    return summarize(msg).catch((e): SummarizeReply => ({ error: errorText(e) }));
  });
}
