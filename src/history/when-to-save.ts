// When the panel saves its conversation (sidepanel/useHistory): when a turn ends, once it is
// compacted, a plan is taken away or a chapter changes (ui/chat/chapters), and when another conversation replaces it while a turn runs (opened from 🕘, or a new one): then the one left is saved
// as stopped, under its own id, and the one opened is not touched. While a turn runs, also when it
// starts, each time a message is added (not as the answer streams) and when a chapter changes: saved
// as stopped (`midTurn`), so that closing the panel mid-turn loses nothing done so far; the save when
// it ends replaces it. A chapter changed between turns, and nothing else, is saved `quiet`: the
// conversation is not moved up the history (its updatedAt) nor the history's retention run.
import { chapterOf, markStopped } from '../core/messages';
import type { SubRun } from '../core/live';
import type { Message, Part } from '../core/types';

export interface PanelConversation {
  id: string;
  history: Message[];
  live: { kind: 'reasoning' | 'text'; text: string }[]; // streaming when it was left
  busy: boolean;
  results?: Part[]; // of the step's calls that had ended, and what those running had done inside (core/messages markStopped)
  subs?: Record<string, SubRun>;
}

export function conversationToSave(before: PanelConversation, now: PanelConversation): { id: string; history: Message[]; midTurn?: true; quiet?: true } | undefined {
  if (before.id !== now.id) return before.busy && before.history.length ? { id: before.id, history: markStopped(before.history, before.live, false, before.results, before.subs) } : undefined;
  if (before.busy && !now.busy && now.history.length) return { id: now.id, history: now.history };
  const chaptered = chapters(now.history) !== chapters(before.history);
  if (now.busy) return now.history.length && (!before.busy || now.history.length !== before.history.length || chaptered) ? { id: now.id, history: markStopped(now.history, []), midTurn: true } : undefined;
  // Compacted between turns or a plan taken away: kept at once; a chapter changed too, quietly when only that.
  if (compactions(now.history) > compactions(before.history) || plansDismissed(now.history) > plansDismissed(before.history)) return { id: now.id, history: now.history };
  return chaptered ? { id: now.id, history: now.history, quiet: true } : undefined;
}

// Where each chapter starts and its title (none: an empty string).
const chapters = (history: Message[]) => (history.some(chapterOf) ? history.map((m) => chapterOf(m) ?? '').join('\n') : '');
const compactions = (history: Message[]) => history.filter((m) => m.compaction).length;
const plansDismissed = (history: Message[]) => history.flatMap((m) => m.parts).filter((p) => p.type === 'tool_call' && p.dismissed).length;
