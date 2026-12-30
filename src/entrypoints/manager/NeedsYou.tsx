// What needs you, one card at a time (manager/needs-queue: the order, and which is shown), on the Agents
// Panel's Home and on a project's page: a session that waits for you, with its chat's own cards, answered
// here; one that failed; a room's blocked task. Answered, the next one comes.
// - Every card stays in the page, hidden while another is shown: what was typed in it is kept.
// - Keys: ← and → move, from anywhere on the page but a field. A and D press the card's own Allow and Deny,
//   only with the focus in the card, when it asks one thing that has them, and once it has been there for a
//   moment (SETTLE_MS): a second press answers neither it again nor the next one unread.
// - The focus that was in a card that went is given to the one in its place; it is never taken from elsewhere.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { hostOf } from '../../core/util';
import { plainTitle } from '../../history/title-links';
import { EMPTY_QUEUE, moved, needsQueue, placeOf, type Need } from '../../manager/needs-queue';
import type { CardAnswer } from '../../manager/protocol';
import type { Session } from '../../manager/sessions';
import type { RoomTask } from '../../rooms/board';
import type { Room } from '../../rooms/store';
import { Icon } from '../../ui/chat-icons';
import { useStableCallback } from '../../ui/useStableCallback';
import type { Confirmation } from '../sidepanel/agent-state';
import { AskingCards } from '../sidepanel/started-under';
import { GoToTabs } from './GoToTabs';
import { RoomMark } from './RoomParts';
import { detailOf } from './SessionList';

export const SETTLE_MS = 500; // on screen this long before A or D answers it
const NO_KEYS = 'input, textarea, select, [contenteditable], [role^="menu"], [role="dialog"]'; // typed in, or with keys of their own

export interface BlockedTask {
  room: Room;
  task: RoomTask;
}

interface Props {
  sessions: Session[]; // those waiting for you or failed, in any order
  now: number;
  cards: Record<string, Confirmation[]>; // what each row's chat asks the user, by row
  onAnswer: (row: string, answer: CardAnswer) => void;
  onOpen: (s: Session) => void;
  tasks?: BlockedTask[]; // of rooms
  onRoom?: (room: Room) => void;
}

// One of them, as its card shows it.
interface Shown extends Need {
  mark?: ReactNode;
  agent: string;
  state: 'waiting' | 'failed';
  label: string;
  title: string;
  onOpen: () => void;
  asks: Confirmation[];
  body: ReactNode;
  actions: ReactNode;
}

function ofSession(s: Session, { now, cards, onAnswer, onOpen }: Props): Shown {
  const asks = s.state === 'waiting' && s.row ? (cards[s.row.key] ?? []) : [];
  const review = s.state === 'waiting' && !asks.length;
  const agent = s.agent ?? '';
  const waits = s.state === 'waiting';
  return {
    id: s.id, waits, at: s.at, agent, state: waits ? 'waiting' : 'failed', label: waits ? 'Waiting for you' : 'Failed', title: plainTitle(s.title), onOpen: () => onOpen(s), asks,
    body: asks.length ? <AskingCards agent={agent} confirmations={asks} send={(a) => s.row && onAnswer(s.row.key, a)} head={false} /> : <div className="overview-detail">{detailOf(s, now) || hostOf(s.row?.status?.url)}</div>,
    actions: (
      <>
        <button className={review ? 'primary' : undefined} onClick={() => onOpen(s)}>{review ? 'Review' : 'Open'}</button>
        <GoToTabs session={s} />
      </>
    ),
  };
}

const ofTask = ({ room, task }: BlockedTask, onRoom?: (room: Room) => void): Shown => ({
  id: `${room.id}:${task.n}`, waits: false, at: task.updatedAt, mark: <RoomMark room={room} small />, agent: `${task.agentName} · ${room.name}`, state: 'waiting', label: 'Blocked',
  title: `#${task.n} ${plainTitle(task.title)}`, onOpen: () => onRoom?.(room), asks: [],
  body: task.reason && <div className="overview-detail">{task.reason}</div>,
  actions: <button onClick={() => onRoom?.(room)}>Open the room</button>,
});

export function NeedsYou(props: Props) {
  const { sessions, tasks = [], onRoom } = props;
  const all = [...sessions.map((s) => ofSession(s, props)), ...tasks.map((t) => ofTask(t, onRoom))];
  const [kept, setKept] = useState(EMPTY_QUEUE);
  const queue = needsQueue(kept, all.map(({ id, waits, at }) => ({ id, waits, at })));
  if (queue !== kept) setKept(queue); // worked out again as they come and go
  const shown = all.find((n) => n.id === queue.shown);
  const { at, of } = placeOf(queue);
  const many = of > 1;
  // One thing asked, with a plain allow or deny. With more in the card, a key would not say which.
  const only = shown?.asks.length === 1 ? shown.asks[0] : undefined;
  const plain = only?.kind === 'action' || only?.kind === 'access';
  const what = shown && `${shown.id} ${shown.asks.map((c) => c.id).join(' ')}`; // changes with what is on screen

  const frame = useRef<HTMLDivElement>(null);
  const since = useRef(0); // when what is on screen came, or a key last answered it
  const held = useRef(false); // the focus was last in the card, though what had it may be gone
  useEffect(() => {
    const onGo = (e: Event) => void (held.current = !!frame.current?.contains(e.target as Node));
    document.addEventListener('focusin', onGo);
    document.addEventListener('pointerdown', onGo);
    return () => {
      document.removeEventListener('focusin', onGo);
      document.removeEventListener('pointerdown', onGo);
    };
  }, []);
  useLayoutEffect(() => {
    since.current = performance.now();
    if (!what) held.current = false;
    const active = document.activeElement;
    if (held.current && (!active || active === document.body || active.closest('[hidden]'))) frame.current?.focus();
  }, [what]);

  const go = (step: -1 | 1) => setKept(moved(queue, step));
  const onKey = useStableCallback((e: KeyboardEvent) => {
    const target = e.target instanceof Element ? e.target : undefined;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || target?.closest(NO_KEYS)) return;
    if (many && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      go(e.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    const decide = { a: 'allow', d: 'deny' }[e.key.toLowerCase()];
    if (!decide || !plain || e.repeat || !target || !frame.current?.contains(target) || performance.now() - since.current < SETTLE_MS) return;
    e.preventDefault();
    since.current = performance.now(); // answered once, though its chat has yet to take it away
    // The card's own button: with its edits and its comment, and off while the card has it off.
    frame.current.querySelector<HTMLButtonElement>(`.needs-item:not([hidden]) [data-decide="${decide}"]`)?.click();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onKey]);

  if (!shown) return null;
  return (
    <section className="overview-needs" aria-label="Needs you">
      <h2 className="overview-working-head"><span className="session-dot waiting" aria-hidden="true" />Needs you</h2>
      <div ref={frame} className={`overview-card needs-card ${shown.state}`} role="group" aria-label={`${shown.agent}: ${shown.title}`} tabIndex={-1}>
        <div className="overview-card-top">
          {shown.mark}
          <span className="overview-agent">{shown.agent}</span>
          <span className={`session-dot ${shown.state}`} aria-hidden="true" />
          <span className="overview-state">{shown.label}</span>
          {many && (
            <span className="needs-nav">
              <button className="icon-button needs-previous" aria-label="Previous" title="Previous (←)" aria-disabled={at === 1} onClick={() => go(-1)}><Icon name="chevron" size={16} /></button>
              <span className="needs-count" role="status">{at} of {of}</span>
              <button className="icon-button" aria-label="Next" title="Next (→)" aria-disabled={at === of} onClick={() => go(1)}><Icon name="chevron" size={16} /></button>
            </span>
          )}
        </div>
        {all.map((n) => (
          <div key={n.id} className="needs-item" hidden={n !== shown}>
            <button className="overview-title" onClick={n.onOpen}>{n.title}</button>
            {n.body}
            <div className="overview-actions">{n.actions}</div>
          </div>
        ))}
        {(plain || many) && (
          <div className="needs-keys">
            {plain && <span>In this card: <kbd>A</kbd> allow <kbd>D</kbd> deny</span>}
            {many && <span><kbd>←</kbd> <kbd>→</kbd> move</span>}
          </div>
        )}
      </div>
    </section>
  );
}
