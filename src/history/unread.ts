// Whether a saved conversation is unread, and what happened in it (the Agents Panel's lists, manager/sessions).
// What is kept of each (history/read-marks): the last thing that happened in it (an answer finished, a turn
// failed, a script in the background ended or woke its chat, a tab watch ended or saw a change, the model
// notified the user), when it was read, and whether the user marked it unread. It is unread when that thing came after it was last read, or by
// that mark. One nothing is kept of is read: those saved before this, and those an older build saved since.
// Pure.
import { lastAnswer } from '../agents/ask';
import { stripMarks } from '../core/origin-marks';
import type { Message } from '../core/types';
import { collapseSpaces, ellipsis } from '../core/util';
import type { ScriptRunning } from '../script/runs';
import { plainTitle } from './title-links';

export interface Happening {
  at: number;
  kind: 'answer' | 'failed' | 'script' | 'watch' | 'notice';
  text: string; // in one line, as its row says it (empty: a turn that ended with no text)
}

export interface ReadMark {
  last?: Happening;
  readAt?: number; // when it was last on screen with something to read
  unread?: true; // marked by hand, until read
}

// By conversation.
export type ReadMarks = Record<string, ReadMark>;

export interface Unread {
  text?: string; // what happened (none known: marked by hand)
  failed: boolean; // its last turn failed
}

const TOLD = new Set<Happening['kind']>(['script', 'watch', 'notice']);
const TEXT_MAX = 160;
const line = (s: string) => ellipsis(collapseSpaces(stripMarks(s)), TEXT_MAX, { total: true });

// Something happened since it was last read.
export const hasNews = (m: ReadMark | undefined): boolean => !!m?.last && m.last.at > (m.readAt ?? 0);

export function unreadOf(m: ReadMark | undefined): Unread | undefined {
  if (!m?.unread && !hasNews(m)) return undefined;
  return { ...(m?.last?.text && { text: m.last.text }), failed: m?.last?.kind === 'failed' };
}

// Read now. The same mark when it was read already.
export const asRead = (m: ReadMark, now: number): ReadMark =>
  unreadOf(m) ? { ...(m.last && { last: m.last }), readAt: Math.max(now, m.last?.at ?? 0) } : m;

export const asUnread = (m: ReadMark | undefined): ReadMark => ({ ...m, unread: true });

// `onScreen`: the user was looking at it, so it is read at once. The answer to what a script or a watch told, or
// after what the model notified, keeps its words while they are unread: that is what happened, the answer only
// follows from it.
export function withHappening(m: ReadMark | undefined, h: Happening, onScreen = false): ReadMark {
  if (m?.last && m.last.at > h.at) return m;
  const woken = h.kind === 'answer' && hasNews(m) && TOLD.has(m!.last!.kind);
  const next: ReadMark = { ...m, last: woken ? { ...m!.last!, at: h.at } : h };
  return onScreen ? asRead(next, h.at) : next;
}

// The marks of Markdown that would show in a line of plain text.
const plain = (markdown: string) => plainTitle(markdown).replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, '').replace(/\*\*|__|`+/g, '');

// How a turn ended: why it failed, else the beginning of its answer. None when the user stopped it.
export function turnHappening(history: Message[], error: string, at: number): Happening | undefined {
  if (error) return { at, kind: 'failed', text: line(error) };
  if (history.at(-1)?.stopped) return undefined;
  const turn = history.slice(history.findLastIndex((m) => m.role === 'user') + 1);
  return { at, kind: 'answer', text: line(plain(lastAnswer(turn))) };
}

// A script in the background ended, or (`woke`) called wake() with that. None when it was stopped.
export function scriptHappening(r: Pick<ScriptRunning, 'tool' | 'state' | 'error'>, at: number, woke?: string): Happening | undefined {
  if (r.state === 'stopped') return undefined;
  const how = woke !== undefined ? `: ${woke}` : r.state === 'failed' ? ` failed: ${r.error ?? ''}` : r.state === 'cut' ? ' was cut short' : ' ended';
  return { at, kind: 'script', text: line(`The script ${r.tool}${how}`) };
}

// A tab watch ended (`said`: how, watches/store endText), or logged a change that wakes its chat.
export const watchHappening = (said: string, at: number, change = false): Happening =>
  ({ at, kind: 'watch', text: line(`The watch ${change ? 'saw a change' : 'ended'}: ${said}`) });

// The model notified the user (user.notify): what it said, and how many it sent after (`more`, "2 more").
export const noticeHappening = (n: { title: string; message?: string }, more: string, at: number): Happening =>
  ({ at, kind: 'notice', text: line([n.message ? `${n.title}: ${n.message}` : n.title, more].filter(Boolean).join(' · ')) });
