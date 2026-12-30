// Which of the page's done sessions leave the sidebar's Current list by themselves, to be found in the
// History: those not touched for a while, and those past the latest few. Closed as their ✕ closes them (their
// conversations stay saved). Never an unread one (nor one whose agent has one), which does not count among those
// few either; never one that needs you or works, the one shown, a room's, one not saved yet,
// nor one whose agent's own sessions are not all done. Pure.
import { isUnread, type Session } from './sessions';

export const DONE_KEPT = 10; // the done sessions that stay, the latest
export const DONE_FOR_MS = 2 * 60 * 60 * 1000; // and for how long one stays

const settled = (s: Session): boolean => s.state === 'done' || s.state === 'stopped';

// `seen`: when a row was last shown in this page (none: never in this visit). The rows to close, each with
// those its agent started.
export function doneToClose(sessions: readonly Session[], seen: (key: string) => number | undefined, now: number, shown?: string): string[] {
  const done = sessions
    .filter((s) => !!s.row && !s.row.removing && s.row.roomId === undefined && !!s.conversation && settled(s) && !isUnread(s) && s.children.every((c) => settled(c) && !c.row?.removing))
    .map((s) => ({ s, at: Math.max(s.at, seen(s.id) ?? 0) }))
    .sort((a, b) => b.at - a.at);
  return done
    .filter(({ s, at }, i) => (i >= DONE_KEPT || now - at > DONE_FOR_MS) && s.id !== shown && !s.children.some((c) => c.id === shown))
    .flatMap(({ s }) => [...s.children.map((c) => c.id), s.id]);
}
