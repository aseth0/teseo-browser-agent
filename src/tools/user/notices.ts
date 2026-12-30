// The notifications the model sends the user (user.notify), as they are kept while the browser is open
// (storage.session, USER_NOTICES): one by each that reached the user as it is, with how many followed it within
// the minute (the brake: those show only as a count). The popup lists them (entrypoints/popup/NoticeLines); the
// background writes them (background/user-notices). Pure.
import { collapseSpaces, ellipsis, isObject } from '../../core/util';
import { fields } from '../define';

export const USER_NOTICES = 'userNotices'; // storage.session: UserNotice[], the oldest first
export const NOTICE_GAP_MS = 60_000; // one by conversation in this long reaches the user as it is
const MOST = 20; // kept, and of one conversation: the oldest go (each is in its chat)
const MOST_OF_ONE = 5;
const TITLE_MAX = 100;
const MESSAGE_MAX = 300;

// What the model wrote.
export interface NoticeText {
  title: string;
  message?: string;
}

export interface UserNotice extends NoticeText {
  id: string;
  conversationId: string;
  conversation: string; // its name
  at: number;
  more: number; // how many followed it, shown as a count
  tabId?: number; // the tab its chat worked on
  seen?: true; // dismissed, or its chat came on screen: not listed, kept for the brake
}

// The arguments of a call, checked: in one line each, and no longer than what a notification shows.
export function noticeOf(args: unknown): NoticeText {
  const { title, message } = fields(args);
  const line = (v: unknown, max: number) => (typeof v === 'string' ? ellipsis(collapseSpaces(v), max, { total: true }) : '');
  const t = line(title, TITLE_MAX);
  if (!t) throw new Error('title: say what happened, in a few words');
  const m = line(message, MESSAGE_MAX);
  return { title: t, ...(m && { message: m }) };
}

const isNotice = (v: unknown): v is UserNotice =>
  isObject(v) && typeof v.id === 'string' && typeof v.conversationId === 'string' && typeof v.title === 'string' && typeof v.at === 'number' && typeof v.more === 'number';
// As far as they can be read: one of another shape (another build's) is left out.
export const noticesOf = (v: unknown): UserNotice[] => (Array.isArray(v) ? v.filter(isNotice) : []);
// Those the popup lists, the latest first.
export const listedNotices = (all: readonly UserNotice[]): UserNotice[] => all.filter((n) => !n.seen).sort((a, b) => b.at - a.at);

// One more, at `n.at`: on its own, or, within the minute of the last of its conversation, one more in that one's
// count (`seconds`: how long ago that one was sent). One seen counts anew, and is listed again.
export function withNotice(all: readonly UserNotice[], n: Omit<UserNotice, 'more' | 'seen'>): { all: UserNotice[]; notice: UserNotice; seconds?: number } {
  const last = all.filter((o) => o.conversationId === n.conversationId).sort((a, b) => b.at - a.at)[0];
  const ago = last ? n.at - last.at : Infinity;
  if (last && ago >= 0 && ago < NOTICE_GAP_MS) {
    const { seen, ...kept } = last;
    const notice: UserNotice = { ...kept, more: (seen ? 0 : last.more) + 1 };
    return { all: all.map((o) => (o === last ? notice : o)), notice, seconds: Math.round(ago / 1000) };
  }
  const notice: UserNotice = { ...n, more: 0 };
  // One seen is kept only as long as the brake needs it.
  const kept = all.filter((o) => !o.seen || n.at - o.at < NOTICE_GAP_MS);
  const own = kept.filter((o) => o.conversationId === n.conversationId);
  const over = new Set(own.slice(0, Math.max(0, own.length + 1 - MOST_OF_ONE)));
  return { all: [...kept.filter((o) => !over.has(o)), notice].slice(-MOST), notice };
}

// Seen: those `which` picks. The same list when none was left to see.
export const withSeen = (all: UserNotice[], which: (n: UserNotice) => boolean): UserNotice[] =>
  all.some((n) => !n.seen && which(n)) ? all.map((n) => (which(n) ? { ...n, seen: true } : n)) : all;

export const moreLine = (n: Pick<UserNotice, 'more'>) => (n.more ? `${n.more} more` : '');
