// Saved conversations attached to your message on their own (Settings → History → Auto-attach): the
// ones your message matches well enough (search/bm25), among all or the pinned ones, each once per
// chat, and not those you already mention with #; each as a card of its matching turns by default.
import { attachedParts, type ContextItem } from '../core/messages';
import { text } from '../core/model-texts';
import { historyAutoOf, historyAutoSource, slugOf } from '../core/sources';
import type { AutoAttachCheck, Message } from '../core/types';
import { autoPicks } from '../storage/auto-picks';
import { ATTACH_UNSEEN, MATCH_THRESHOLD, type AttachDefaults, type AutoAttach } from '../storage/settings-types';
import type { QueryTurn } from '../memory/query-meaning';
import type { SemanticTarget } from '../memory/semantic';
import { cardText, cardUnits } from './card';
import { unitsMeaning } from './card-meaning';
import { savedTurns } from './turns';
import { historySlugs } from './mention';
import { readBlock } from './read';
import { rankSaved, wholeOf } from './search';
import type { ConversationMeta } from './store';

export const AUTO_DEFAULTS = { threshold: MATCH_THRESHOLD, max: 1, most: 3, scope: 'all', attach: 'card' } as const satisfies AttachDefaults & Pick<Required<AutoAttach>, 'scope' | 'attach'>;

// The conversations attached on their own earlier in this chat.
const attachedBefore = (history: Message[]) => new Set(attachedParts(history).map((p) => historyAutoOf(p.source)?.id ?? '').filter(Boolean));

// From the conversations ranked against a text (history/rank, how rare a word is from every saved
// one, as Settings → History's playground ranks them), those that go on their own, and the best
// candidate even under the match needed (for the views).
export function historyPicks<C extends ConversationMeta>(
  ranked: { conv: C; match: number }[],
  typed: string,
  history: Message[],
  settings: AutoAttach,
): { picks: { conv: C; match: number }[]; check: AutoAttachCheck } {
  const threshold = settings.threshold ?? AUTO_DEFAULTS.threshold;
  const scope = settings.scope ?? AUTO_DEFAULTS.scope;
  const skip = attachedBefore(history);
  const mentioned = new Set(historySlugs(typed));
  const candidates = ranked.filter(({ conv: c }) => (scope === 'all' || c.pinned) && !skip.has(c.id) && !mentioned.has(slugOf(c.title)));
  const best = candidates[0] && { title: candidates[0].conv.title, match: Math.round(candidates[0].match * 100) };
  const picks = autoPicks(candidates, settings, AUTO_DEFAULTS);
  return { picks, check: { threshold, scope, ...(best && { best }) } };
}

// What goes: each conversation's card (history/card), its pieces by meaning too when `meaning` is
// given (Also match by meaning, with Memory's Semantic search; `failed` when it could not be asked), or
// with Attach as "whole" the conversation by its turns (history/turns), cut to Settings → Limits.
export async function autoAttachItems(
  typed: string,
  history: Message[],
  settings: AutoAttach,
  currentId?: string,
  meaning?: { target: SemanticTarget; turn?: QueryTurn },
  readsOn = true, // history.read is offered: a card says how to read more of its conversation
): Promise<{ items: ContextItem[]; check?: AutoAttachCheck; failed?: boolean }> {
  if (!settings.enabled || !typed.trim()) return { items: [] };
  const { ranked, loaded } = await rankSaved(typed, { except: currentId, unseen: ATTACH_UNSEEN });
  const { picks, check } = historyPicks(ranked.map(({ meta, match }) => ({ conv: meta, match })), typed, history, settings);
  const whole = await wholeOf(picks.map((p) => p.conv.id), loaded); // only those that go are read whole
  const asCard = (settings.attach ?? AUTO_DEFAULTS.attach) === 'card';
  let failed = false;
  const items: ContextItem[] = [];
  for (const { conv: { id }, match } of picks) {
    const conv = whole.get(id);
    if (!conv) continue; // deleted since
    const pct = Math.round(match * 100);
    let body: string;
    if (asCard) {
      const t = savedTurns(conv.history);
      const { units } = cardUnits(conv, t);
      const close = meaning ? await unitsMeaning(meaning.target, units, typed, currentId, meaning.turn) : {};
      failed ||= !!close.failed;
      body = cardText(conv, typed, pct, close.meaning, { t, units }, readsOn);
    } else body = `${text('history.auto_note', { score: String(pct) })}\n${readBlock(conv, { attached: true })}`;
    items.push({ kind: 'page', source: historyAutoSource(conv.id, pct, conv.title), text: body });
  }
  return { items, check, ...(failed && { failed }) };
}
