// The model told how much of its context window the request takes (Settings → Compaction → When):
// on every request, or only past a threshold, at the end of the request (core/agent-loop), so that
// what goes before it stays the same for the server's prompt cache. Only what is sent: the history and
// the chat never keep it. Never on a window that is only a guess (Settings → Compaction's for an
// unknown one), whose numbers would mislead.
import { text } from '../core/model-texts';
import type { Message, WindowSource } from '../core/types';
import type { UsageNoticeSettings } from '../storage/settings-types';
import { numberText } from '../core/util';

export const USAGE_NOTICE_DEFAULTS = { mode: 'always', threshold: 70 } as const;
export const USAGE_NOTICE_RANGE = [30, 99] as const;
export type UsageNotice = { mode: NonNullable<UsageNoticeSettings['mode']>; threshold: number };

export function usageNoticeOf(s: UsageNoticeSettings | undefined): UsageNotice {
  const t = s?.threshold;
  const threshold = t === undefined || !Number.isFinite(t) ? USAGE_NOTICE_DEFAULTS.threshold : Math.min(USAGE_NOTICE_RANGE[1], Math.max(USAGE_NOTICE_RANGE[0], Math.round(t)));
  return { mode: s?.mode ?? USAGE_NOTICE_DEFAULTS.mode, threshold };
}

// The line for a request of `used` tokens (as estimated, corrected for the model) in a window of
// `window`; none when it is off, under the threshold in that mode, or the window is unknown or a guess.
// `canCompact`: the model is offered chat.compact, which the warning names.
export function usageNotice(cfg: UsageNotice, used: number, window: number | undefined, source: WindowSource | undefined, canCompact = true): string | undefined {
  if (cfg.mode === 'off' || !window || source === 'default') return undefined;
  const percent = Math.round((used / window) * 100);
  const past = percent >= cfg.threshold;
  if (cfg.mode === 'threshold' && !past) return undefined;
  const fields = { used: numberText(used), window: numberText(window), percent: String(percent) };
  return text(!past ? 'run.context_used' : canCompact ? 'run.context_nearly_full' : 'run.context_nearly_full_no_compact', fields);
}

// The rounds of tool calls of the run so far (`used`) out of its limit (`max`), at the end of every
// request after the context-use line: only sent, as that is.
export const toolRoundsLine = (used: number, max: number): string => text('run.tool_rounds', { used: String(used), max: String(max) });

// The lines given, each on its own line; none when there is none.
export const endLines = (...lines: (string | undefined)[]): string | undefined => lines.filter(Boolean).join('\n') || undefined;

// The messages with the line at their end: after the last tool result, or as a part of your message.
export function withUsageNotice(messages: Message[], notice: string | undefined): Message[] {
  const last = messages.at(-1);
  if (!notice || !last) return messages;
  const at = last.parts.findLastIndex((p) => p.type === 'tool_result');
  const parts = last.role === 'tool' && at >= 0
    ? last.parts.map((p, i) => (i === at && p.type === 'tool_result' ? { ...p, content: `${p.content}\n\n${notice}` } : p))
    : [...last.parts, { type: 'text' as const, text: notice }];
  return [...messages.slice(0, -1), { ...last, parts }];
}
