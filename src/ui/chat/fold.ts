// A long conversation with its older part folded: the chat draws its last turns (Settings → Appearance →
// Long conversations) and keeps the ones before behind a mark you open (FoldMark). Drawing is what a long
// conversation costs, and it is paid again for each message that joins it; nothing here changes what the
// model gets (that is compaction's), what is saved, or what a copy or an export holds. No React here.
import type { Message } from '../../core/types';
import type { ChatView } from '../../storage/settings-types';
import { keyOf } from '../keys';
import { chapterOf } from './chapters';
import { whole, type Turn } from './turns';

export const FOLD_DEFAULT = 30; // turns drawn
export const FOLD_STEP = 20; // turns one "Show more" opens
export const FOLD_CHOICES = [10, 30, 60, 0] as const; // 0: all of them, no fold

// How many of the last turns the chat draws; 0: every one.
export const foldTurnsOf = (view: ChatView | undefined): number => {
  const n = view?.foldTurns;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : FOLD_DEFAULT;
};

// What a turn starts with: its key names the turn while the conversation goes on (ui/keys).
const firstOf = (turn: Turn): Message => turn.user ?? turn.messages[0]!;
export const turnKey = (turn: Turn): string => keyOf(firstOf(turn));

// The first turn drawn: the last `last` ones, or from the turn you opened it to (`opened`, its key; 'all':
// every one) when that is further up. A turn that is gone (regenerated away) opens nothing.
export function shownFrom(turns: Turn[], last: number, opened?: string): number {
  if (last <= 0 || opened === 'all') return 0;
  const base = Math.max(0, turns.length - last);
  if (opened === undefined) return base;
  const at = turns.findIndex((t) => turnKey(t) === opened);
  return at < 0 ? base : Math.min(at, base);
}

// The turn a message of the history is in (the message itself, a piece of it, or a copy under its key).
export function turnOf(turns: Turn[], message: Message): number {
  const m = whole(message);
  const key = keyOf(m);
  return turns.findIndex((t) => [t.user, ...t.messages].some((x) => x !== undefined && (x === m || keyOf(x) === key)));
}

// When a turn began: its first phase's time (core/phases), kept on your message; none in a conversation
// saved before they were.
const startedAt = (turn: Turn): number | undefined => turn.user?.phases?.[0]?.at;

// The chapters a turn starts: on your message, on its answer.
const chaptersIn = (turn: Turn): string[] =>
  [turn.user, ...(turn.answer ? [whole(turn.answer)] : [])].flatMap((m) => (m && chapterOf(m) ? [chapterOf(m)!] : []));

export interface Folded {
  turns: number; // not drawn
  since?: number; // when the first and the last of them began, where known
  until?: number;
  chapters: number; // started in them
  chapter?: { title: string; at: number }; // the last of those: the one the first turn drawn is in, and the turn it starts at
}

// What is behind the mark, with the turns from `from` on drawn; none when every turn is.
export function foldedOf(turns: Turn[], from: number): Folded | undefined {
  if (from <= 0) return undefined;
  const hidden = turns.slice(0, from);
  const times = hidden.flatMap((t) => startedAt(t) ?? []);
  const starts = hidden.flatMap((t, at) => chaptersIn(t).map((title) => ({ title, at })));
  return { turns: hidden.length, since: times[0], until: times.at(-1), chapters: starts.length, chapter: starts.at(-1) };
}

// The first turn drawn after one more step: FOLD_STEP turns further up.
export const moreFrom = (from: number): number => Math.max(0, from - FOLD_STEP);

const DAY = { day: 'numeric' } as const;
const DAY_MONTH = { day: 'numeric', month: 'short' } as const;
const fmt = (at: number, o: Intl.DateTimeFormatOptions, year: boolean) => new Date(at).toLocaleDateString('en-GB', { ...o, ...(year && { year: 'numeric' }) });

// The days a stretch of turns spans, short: "19 Dec", "12–19 Dec", "28 Nov – 3 Dec"; with the year when
// it is not this one.
export function foldDates(since: number | undefined, until: number | undefined, now = Date.now()): string {
  if (since === undefined || until === undefined) return '';
  const a = new Date(since);
  const b = new Date(until);
  const year = b.getFullYear() !== new Date(now).getFullYear();
  const sameMonth = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  if (sameMonth && a.getDate() === b.getDate()) return fmt(until, DAY_MONTH, year);
  if (sameMonth) return `${fmt(since, DAY, false)}–${fmt(until, DAY_MONTH, year)}`;
  return `${fmt(since, DAY_MONTH, a.getFullYear() !== b.getFullYear())} – ${fmt(until, DAY_MONTH, year)}`;
}
