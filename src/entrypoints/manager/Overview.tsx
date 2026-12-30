// The Agents Panel's Home, shown when no session is: what needs you, one card at a time, answered here
// (NeedsYou: a session's cards, as its chat tells them; those that failed; a room's tasks that are blocked);
// then what is at work as cards (one line when nothing is); then, centered in the room left, the box that starts
// a session with its first message (StartBox), with no page: of no project, in one, or written to a room. The calendar of every session is the History's
// (HistoryPage); a project's and a room's pages keep their own.
import type { ReactNode } from 'react';
import { hostOf } from '../../core/util';
import { plainTitle } from '../../history/title-links';
import type { Session, SessionState } from '../../manager/sessions';
import type { CardAnswer } from '../../manager/protocol';
import type { Board } from '../../rooms/board';
import type { Project } from '../../projects/store';
import type { Room } from '../../rooms/store';
import { DEFAULT_AGENT_ID } from '../../agents/builtins';
import type { Confirmation } from '../sidepanel/agent-state';
import { detailOf } from './SessionList';
import { GoToTabs } from './GoToTabs';
import { NeedsYou } from './NeedsYou';
import { StartBox, type StartFrom, type StartTo } from './StartBox';

const ORDER: Partial<Record<SessionState, number>> = { waiting: 0, failed: 1, working: 2, script: 3, watching: 4 };
const LABEL: Partial<Record<SessionState, string>> = { working: 'Working', script: 'Running a script', watching: 'Watching a tab' };

// The sessions that need you or are at work, those under another too.
const atWork = (sessions: Session[]): Session[] =>
  sessions.flatMap((s) => [...(ORDER[s.state] !== undefined ? [s] : []), ...atWork(s.children)]);

export interface OverviewProps extends StartFrom {
  sessions: Session[];
  now: number;
  heading?: ReactNode; // over it, what its sessions are of (a project, with its button)
  foot?: ReactNode; // under it (a project's memory)
  cards: Record<string, Confirmation[]>; // what each row's chat asks the user, by row
  onAnswer: (row: string, answer: CardAnswer) => void;
  rooms: readonly Room[]; // those whose blocked tasks show, and the box can write to
  boards: Record<string, Board | undefined>;
  onRoom: (room: Room) => void;
  onOpen: (s: Session) => void;
  projects: readonly Project[]; // those the box can start a session in
  onStart: (text: string, to: StartTo) => void; // a session with that first message, from the box
  focusBox?: boolean; // New session was pressed: the caret goes to the box, which says so (`onBoxFocused`)
  onBoxFocused?: () => void;
}

// A session at work, as a card.
function WorkingCard({ s, now, onOpen }: { s: Session; now: number; onOpen: () => void }) {
  return (
    <div className={`overview-card ${s.state}`}>
      <div className="overview-card-top">
        <span className="overview-agent">{s.agent}</span>
        <span className={`session-dot ${s.state}`} aria-hidden="true" />
        <span className="overview-state">{LABEL[s.state]}</span>
      </div>
      <button className="overview-title" onClick={onOpen}>{plainTitle(s.title)}</button>
      <div className="overview-detail">{detailOf(s, now) || hostOf(s.row?.status?.url)}</div>
      <div className="overview-actions">
        <button onClick={onOpen}>Open</button>
        <GoToTabs session={s} />
      </div>
    </div>
  );
}

export function Overview({ sessions, now, heading, foot, cards, onAnswer, rooms, boards, onRoom, onOpen, agents, profiles, projects, onStart, focusBox, onBoxFocused }: OverviewProps) {
  const all = atWork(sessions).sort((a, b) => ORDER[a.state]! - ORDER[b.state]!);
  const needs = all.filter((s) => s.state === 'waiting' || s.state === 'failed');
  const working = all.filter((s) => s.state === 'working' || s.state === 'script' || s.state === 'watching');
  const blocked = rooms.flatMap((r) => (boards[r.id]?.tasks ?? []).filter((t) => t.state === 'blocked').map((t) => ({ room: r, task: t })));
  return (
    <div className="overview home">
      {heading}
      <NeedsYou sessions={needs} now={now} cards={cards} onAnswer={onAnswer} onOpen={onOpen} tasks={blocked} onRoom={onRoom} />
      <section className="overview-working" aria-label="Working">
        <h2 className="overview-working-head">
          <span className={`session-dot ${working.length ? 'working' : 'saved'}`} aria-hidden="true" />
          At work
          <span className="overview-working-count">{working.length ? `${working.length}` : 'Nothing at work'}</span>
        </h2>
        {working.length > 0 && <div className="overview-cards">{working.map((s) => <WorkingCard key={s.id} s={s} now={now} onOpen={() => onOpen(s)} />)}</div>}
      </section>
      <section className="home-start" aria-label="Start a session">
        <h2>What's next?</h2>
        <StartBox large label="Start a session" placeholder="Describe a task or ask a question" agents={agents} profiles={profiles} agentId={DEFAULT_AGENT_ID} projects={projects} rooms={rooms} onStart={onStart} focus={focusBox} onFocused={onBoxFocused} />
      </section>
      {foot}
    </div>
  );
}
