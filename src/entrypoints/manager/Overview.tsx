// The Agents Panel's Home, shown when no session is: what needs you, answered here (a session's cards, as
// its chat tells them: Allow, Deny, a question's answer, more steps), with a room's tasks that are blocked;
// then what is at work as cards (one line when nothing is). The calendar of every session is the History's
// (HistoryPage); a project's and a room's pages keep their own.
import type { ReactNode } from 'react';
import { hostOf } from '../../core/util';
import { Icon } from '../../ui/chat-icons';
import { plainTitle } from '../../history/title-links';
import { needingYou, type Session, type SessionState } from '../../manager/sessions';
import { goToTab } from '../../manager/tabs';
import type { CardAnswer } from '../../manager/protocol';
import type { Board } from '../../rooms/board';
import type { Room } from '../../rooms/store';
import type { Confirmation } from '../sidepanel/agent-state';
import { AskingCards } from '../sidepanel/started-under';
import { detailOf } from './SessionList';
import { RoomMark } from './RoomParts';

const ORDER: Partial<Record<SessionState, number>> = { waiting: 0, failed: 1, working: 2, script: 3, watching: 4 };
const LABEL: Partial<Record<SessionState, string>> = { waiting: 'Waiting for you', failed: 'Failed', working: 'Working', script: 'Running a script', watching: 'Watching a tab' };

// The sessions at work, those under another too.
const atWork = (sessions: Session[]): Session[] =>
  sessions.flatMap((s) => [...(ORDER[s.state] !== undefined ? [s] : []), ...atWork(s.children)]);

export interface OverviewProps {
  sessions: Session[];
  now: number;
  heading?: ReactNode; // over it, what its sessions are of (a project, with its button)
  foot?: ReactNode; // under it (a project's memory)
  cards: Record<string, Confirmation[]>; // what each row's chat asks the user, by row
  onAnswer: (row: string, answer: CardAnswer) => void;
  rooms: readonly Room[]; // those whose blocked tasks show (none in a project)
  boards: Record<string, Board | undefined>;
  onRoom: (room: Room) => void;
  onOpen: (s: Session) => void;
}

// A session that needs you or works, as a card (its cards answered here); a project's page shows them too.
export function OverviewCard({ s, now, cards, onAnswer, onOpen }: { s: Session; now: number; cards: Confirmation[]; onAnswer: (a: CardAnswer) => void; onOpen: () => void }) {
  const tab = s.row && !s.row.stopped ? s.row.tabId : undefined;
  const asks = s.state === 'waiting' && cards.length > 0;
  return (
    <div className={`overview-card ${s.state}`}>
      <div className="overview-card-top">
        <span className="overview-agent">{s.agent}</span>
        <span className={`session-dot ${s.state}`} aria-hidden="true" />
        <span className="overview-state">{LABEL[s.state]}</span>
      </div>
      <button className="overview-title" onClick={onOpen}>{plainTitle(s.title)}</button>
      {asks ? <AskingCards agent={s.agent ?? ''} confirmations={cards} send={onAnswer} head={false} /> : <div className="overview-detail">{detailOf(s, now) || hostOf(s.row?.status?.url)}</div>}
      <div className="overview-actions">
        <button className={s.state === 'waiting' && !asks ? 'primary' : undefined} onClick={onOpen}>{s.state === 'waiting' && !asks ? 'Review' : 'Open'}</button>
        {tab !== undefined && <button onClick={() => void goToTab(tab)}><Icon name="goTo" /> Go to its tab</button>}
      </div>
    </div>
  );
}

export function Overview({ sessions, now, heading, foot, cards, onAnswer, rooms, boards, onRoom, onOpen }: OverviewProps) {
  const all = atWork(sessions).sort((a, b) => ORDER[a.state]! - ORDER[b.state]!);
  const needs = all.filter((s) => s.state === 'waiting' || s.state === 'failed');
  const working = all.filter((s) => s.state === 'working' || s.state === 'script' || s.state === 'watching');
  const blocked = rooms.flatMap((r) => (boards[r.id]?.tasks ?? []).filter((t) => t.state === 'blocked').map((t) => ({ room: r, task: t })));
  const need = needingYou(sessions) + blocked.length;
  const card = (s: Session) => <OverviewCard key={s.id} s={s} now={now} cards={s.row ? (cards[s.row.key] ?? []) : []} onAnswer={(a) => s.row && onAnswer(s.row.key, a)} onOpen={() => onOpen(s)} />;
  return (
    <div className="overview">
      {heading}
      {need > 0 && (
        <section className="overview-needs" aria-label="Needs you">
          <h2 className="overview-working-head"><span className="session-dot waiting" aria-hidden="true" />Needs you<span className="overview-working-count">{need}</span></h2>
          <div className="overview-cards">
            {needs.map(card)}
            {blocked.map(({ room, task }) => (
              <div key={`${room.id}:${task.n}`} className="overview-card waiting">
                <div className="overview-card-top">
                  <RoomMark room={room} small /><span className="overview-agent">{task.agentName} · {room.name}</span>
                  <span className="session-dot waiting" aria-hidden="true" /><span className="overview-state">Blocked</span>
                </div>
                <button className="overview-title" onClick={() => onRoom(room)}>#{task.n} {plainTitle(task.title)}</button>
                {task.reason && <div className="overview-detail">{task.reason}</div>}
                <div className="overview-actions"><button onClick={() => onRoom(room)}>Open the room</button></div>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="overview-working" aria-label="Working">
        <h2 className="overview-working-head">
          <span className={`session-dot ${working.length ? 'working' : 'saved'}`} aria-hidden="true" />
          At work
          <span className="overview-working-count">{working.length ? `${working.length}` : 'Nothing at work'}</span>
        </h2>
        {working.length > 0 && <div className="overview-cards">{working.map(card)}</div>}
      </section>
      {foot}
    </div>
  );
}
