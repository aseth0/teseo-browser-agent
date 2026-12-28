// Chapters of a conversation: you pin one of your messages or an answer as where a chapter starts, with
// a title; the chat shows a divider above it and lists them in its contents. Kept on the message itself
// (Message.chapter), so a message that goes (regenerated, dropped after one regenerated) takes its
// chapter with it and none is left pointing nowhere. Only the chat reads them: nothing of them goes to
// the model. No React here.
import { stripMarks } from '../../core/model-texts';
import type { Message } from '../../core/types';
import { chapterOf, isPanelNotice } from '../../core/messages';
import { keptFrom } from '../../core/turns';

export { chapterOf };
import { keyOf, sameKey } from '../keys';
import { turnsOf, typedText, whole } from './turns';
import { collapseSpaces } from '../../core/util';

export const CHAPTER_TITLE_MAX = 80;
const DEFAULT_TITLE_MAX = 40;

// What you see of a message: your typed text, or the answer's text.
const textOf = (m: Message) => (m.role === 'assistant' ? stripMarks(m.parts.map((p) => (p.type === 'text' && !p.context ? p.text : '')).join(' ')) : typedText(m));

// The title a chapter starts with: the message's first words, cut at a word under 40 characters.
export function defaultChapterTitle(m: Message): string {
  const words = textOf(m)
    .replace(/[#*_`>[\]]+/g, ' ') // Markdown marks
    .replace(/\s+/g, ' ')
    .trim();
  if (words.length <= DEFAULT_TITLE_MAX) return words || 'Chapter';
  const cut = words.slice(0, DEFAULT_TITLE_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > DEFAULT_TITLE_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, '')}…`;
}

// A title as typed, made one line and not too long; empty, the message's default.
export function chapterTitle(typed: string, m: Message): string {
  const title = collapseSpaces(typed).slice(0, CHAPTER_TITLE_MAX).trim();
  return title || defaultChapterTitle(m);
}

// The history with a chapter started at `m` (titled `title`), or taken away (`title` undefined). `m`
// is found as it is, or by its key (ui/keys): the turn going on may have replaced it with a copy
// (its context added, its phases kept). The same history when it is not there (gone meanwhile) or
// nothing changes.
export function withChapter(history: Message[], m: Message, title: string | undefined): Message[] {
  let at = history.indexOf(m);
  if (at < 0) at = history.findIndex((x) => keyOf(x) === keyOf(m));
  if (at < 0 || history[at]!.chapter === title) return history;
  const { chapter: _old, ...rest } = history[at]!;
  const next = [...history];
  next[at] = sameKey(history[at]!, title === undefined ? rest : { ...rest, chapter: title }); // its view stays (what is unfolded)
  return next;
}

export interface ChapterEntry {
  message: Message;
  title: string;
  index: number; // in the history
  compacted: boolean; // a later compaction sends it to the model trimmed or summarized (the chat keeps it whole)
}

// The messages that can start a chapter, those the chat shows a divider above: your messages (not a
// notice from the Agents Panel) and the turns' answers.
export function chapterStarts(history: Message[]): Set<Message> {
  return new Set(turnsOf(history).flatMap((t) => [...(t.user && !isPanelNotice(t.user) ? [t.user] : []), ...(t.answer ? [whole(t.answer)] : [])]));
}

// The conversation's chapters, in order. A chapter kept on another message (a newer build's, or
// edited by hand) is left out of the list: it has no divider to go to.
export function chaptersOf(history: Message[]): ChapterEntry[] {
  if (!history.some(chapterOf)) return [];
  const starts = chapterStarts(history);
  const last = history.findLastIndex((m) => !!m.compaction?.turns);
  const compactedBefore = last < 0 ? last : keptFrom(history[last]!, last);
  return history.flatMap((message, index) => {
    const title = chapterOf(message);
    return title && starts.has(message) ? [{ message, title, index, compacted: index < compactedBefore }] : [];
  });
}

// `to`, the same conversation as the run going on sends it again (sidepanel/agent-state, 'resume'),
// with the chapters `from` had, the history this chat showed: a chapter pinned since the run started
// is not lost. By place, a message of the same role. The same array when none is carried.
export function carryChapters(from: Message[], to: Message[]): Message[] {
  let next = to;
  to.forEach((m, i) => {
    const carried = carriedChapter(from, i, m);
    if (carried === m) return;
    if (next === to) next = [...to];
    next[i] = carried;
  });
  return next;
}

// `m`, at place `i`, with the chapter the message there in `from` had (none of its own).
export function carriedChapter(from: Message[], i: number, m: Message): Message {
  const was = from[i];
  const title = was && was.role === m.role ? chapterOf(was) : undefined;
  return title && !chapterOf(m) ? { ...m, chapter: title } : m;
}


// Whether `after` is `before` with only chapters started, retitled or taken away: the chat stays where
// you are reading (sidepanel/useFollowScroll).
export function onlyChaptersChanged(before: Message[], after: Message[]): boolean {
  if (before === after || before.length !== after.length) return false;
  return after.every((m, i) => {
    const was = before[i]!;
    if (m === was) return true;
    if (m.chapter === was.chapter) return false;
    const { chapter: _a, ...rest } = m;
    const { chapter: _b, ...old } = was;
    const keys = Object.keys(rest) as (keyof typeof rest)[];
    return keys.length === Object.keys(old).length && keys.every((k) => rest[k] === old[k]);
  });
}
