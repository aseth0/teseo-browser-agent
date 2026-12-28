// A run compacting its own conversation between two steps (core/agent-loop LoopContext.compact): when the
// model called chat.compact in the step, or on its own once the next request would nearly fill the model's
// window (midTurnThreshold: 95 %, or Settings → Compaction's threshold when that is higher). The same compaction as the chat's (sidepanel/
// useCompaction): everything so far summarized, kept on the step's results message.
import { errorText } from '../core/errors';
import { compactAsked, compactedTokens, compactionOf, compactionStep, COMPACT_TOOL_NAME, midTurnThreshold, shortOf, summaryInput } from '../context/compaction';
import { corrected } from '../context/budget';
import type { LoopContext } from '../core/agent-loop';
import { stripMarks } from '../core/model-texts';
import { toWireName, type ToolRegistry } from '../core/tool-registry';
import type { Compaction } from '../core/types';
import { transcriptOf } from '../history/read';
import type { ProviderConfig, Settings } from '../storage/settings';
import { wentMasked } from '../word-blacklist/gate';
import { summarize } from './summarize';

// On its own, not again until the run has gone on this many messages since the last one: a context that
// stays over the threshold with the summary alone (the system prompt and the tools take it) is not
// summarized at every step.
const AUTO_AFTER = 6;

type Target = { cfg: ProviderConfig; model: string; window?: number; ratio?: number };

export const runCompaction = (settings: Settings, target: Target, tools: ToolRegistry, conversationId: string | undefined): NonNullable<LoopContext['compact']> => {
  const cfg = compactionOf(settings.compaction);
  const offered = !!tools.get(toWireName(COMPACT_TOOL_NAME));
  return async (messages, size, signal) => {
    const asked = offered ? compactAsked(messages) : undefined;
    const { window } = target;
    if (!asked) {
      if (!cfg.auto || !window) return {};
      const last = messages.findLastIndex((m) => m.compaction);
      if (last >= 0 && messages.length - last <= AUTO_AFTER) return {};
      if ((size() / window) * 100 < midTurnThreshold(cfg.threshold)) return {};
    }
    const used = size();
    const step = compactionStep(messages, cfg, { used, window, canSummarize: true, ratio: target.ratio });
    if (!step) return {};
    const compaction: Compaction = {
      at: Date.now(), turns: step.turns, trimmed: cfg.trim, through: true, before: step.before, after: step.after, ranAfter: messages.length - 1, // the chat had not the step's results yet
      ...(asked?.instructions && { instructions: asked.instructions }),
    };
    let note: string | undefined;
    if (step.summarize) {
      const by = cfg.providerId && cfg.model ? { providerId: cfg.providerId, model: cfg.model } : { providerId: target.cfg.id, model: target.model };
      const input = summaryInput(messages, messages.length, cfg.trim);
      const transcript = stripMarks(transcriptOf({ history: input.messages }));
      const earlier = stripMarks(transcriptOf({ history: input.earlier }));
      const reply = await summarize({ ...by, transcript, ...(earlier && { earlier }), maxWords: cfg.maxWords, masked: wentMasked(messages), conversationId, ...(asked?.instructions && { instructions: asked.instructions }) }, signal)
        .catch((e: unknown) => ({ error: errorText(e) }));
      if (signal.aborted) return {};
      if ('summary' in reply) compaction.summary = reply.summary;
      else note = `Not summarized (${reply.error}): the conversation so far goes trimmed only.`;
    }
    compaction.after = corrected(compactedTokens(messages, step.at, compaction), target.ratio);
    if (window) {
      const fixed = Math.max(0, used - step.before);
      const short = shortOf(fixed + compaction.after, (window * cfg.threshold) / 200, fixed, window);
      if (short.short) compaction.short = short.short;
    }
    return { compaction, ...(note && { note }) };
  };
};
