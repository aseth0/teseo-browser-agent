// A project's own page in the Agents Panel ("Start here"): a cover in its colour with its box, its name and
// what it is about; a box that starts a session in it at once (its first message, with the agent chosen);
// then its activity, what needs you first (answered here, as on Home) and its sessions by day, with its
// memory and what it is set to beside; then its calendar (as Home's). Its sessions open from here; Edit opens its form.
import { useState, type CSSProperties, type FormEvent } from 'react';
import type { AgentProfile } from '../../agents/profiles';
import { agentLabel } from '../../agents/profiles';
import { plainTitle } from '../../history/title-links';
import type { MemoryItem } from '../../memory/store';
import type { CardAnswer } from '../../manager/protocol';
import type { Session, SessionState } from '../../manager/sessions';
import type { Project } from '../../projects/store';
import { Icon } from '../../ui/chat-icons';
import type { Confirmation } from '../sidepanel/agent-state';
import { Calendar } from './Calendar';
import { OverviewCard } from './Overview';
import { ProjectMark } from './ProjectParts';
import { ProjectMemory } from './ScopeMemory';
import { detailOf } from './SessionList';

const DAY = 86_400_000;
const SHOWN = 30; // sessions listed by day; the rest are in its history (the sidebar)
const STATE: Partial<Record<SessionState, string>> = { waiting: 'Waiting for you', failed: 'Failed', working: 'Working', script: 'Running a script', watching: 'Watching a tab', stopped: 'Stopped', done: 'Done' };

// Today, Yesterday, This week (the six days before), or Earlier: by when it was last touched.
export function dayOf(at: number, now: number): string {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = today.getTime();
  return at >= start ? 'Today' : at >= start - DAY ? 'Yesterday' : at >= start - 6 * DAY ? 'This week' : 'Earlier';
}

const timeOf = (at: number, now: number) => {
  const d = new Date(at);
  return dayOf(at, now) === 'Today' ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

interface Props {
  project: Project;
  sessions: Session[]; // its own
  now: number;
  agents: AgentProfile[]; // those a session can start with
  agentId: string; // the one it starts with
  memory: MemoryItem[]; // its own
  cards: Record<string, Confirmation[]>;
  onAnswer: (row: string, answer: CardAnswer) => void;
  onStart: (text: string, agentId: string) => void;
  onOpen: (s: Session) => void;
  onEdit: () => void;
  projects: readonly Project[];
}

export function ProjectPage({ project, sessions, now, agents, agentId, memory, cards, onAnswer, onStart, onOpen, onEdit, projects }: Props) {
  const [text, setText] = useState('');
  const [agent, setAgent] = useState(agentId);
  const picked = agents.some((a) => a.id === agent) ? agent : agentId;
  const needs = sessions.filter((s) => s.state === 'waiting' || s.state === 'failed');
  const rest = sessions.filter((s) => !needs.includes(s));
  const start = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onStart(text.trim(), picked);
    setText('');
  };
  return (
    <div className="overview project-page" style={{ '--project': project.color } as CSSProperties}>
      <div className="project-cover" aria-hidden="true"><ProjectMark project={project} /></div>
      <div className="project-page-head">
        <div>
          <h1>{project.name}</h1>
          {project.description?.trim() && <p className="muted">{project.description}</p>}
        </div>
        <button className="icon-button" onClick={onEdit} title="Edit the project" aria-label="Edit the project"><Icon name="settings" size={16} /></button>
      </div>
      <form className="project-start" onSubmit={start} aria-label={`Start a session in ${project.name}`}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Start a session in ${project.name}…`} aria-label="Its first message" />
        <select value={picked} onChange={(e) => setAgent(e.target.value)} aria-label="Its agent" title="The agent it starts with">
          {agents.map((a) => <option key={a.id} value={a.id}>{agentLabel(a)}</option>)}
        </select>
        <button className="primary" type="submit" disabled={!text.trim()}>Send</button>
      </form>
      <div className="project-page-cols">
        <div className="project-activity">
          {needs.length > 0 && (
            <section className="overview-needs" aria-label="Needs you">
              <h2 className="overview-working-head"><span className="session-dot waiting" aria-hidden="true" />Needs you<span className="overview-working-count">{needs.length}</span></h2>
              <div className="overview-cards">
                {needs.map((s) => <OverviewCard key={s.id} s={s} now={now} cards={s.row ? (cards[s.row.key] ?? []) : []} onAnswer={(a) => s.row && onAnswer(s.row.key, a)} onOpen={() => onOpen(s)} />)}
              </div>
            </section>
          )}
          <SessionsByDay sessions={rest} now={now} onOpen={onOpen} empty={needs.length ? 'Nothing else yet.' : 'No sessions yet: write above to start the first.'} />
        </div>
        <div className="project-side">
          <ProjectMemory items={memory} internal={project.memory === 'internal'} />
          <section className="overview-working" aria-label="Set to">
            <h2 className="overview-working-head">Set to<span className="spacer" /><button className="link-button" onClick={onEdit}>Edit</button></h2>
            <div className="project-chips">
              <span className="room-chip" title="The agent its sessions start with">{agentLabel(agents.find((a) => a.id === agentId) ?? { name: 'Browser' })} by default</span>
              <span className="room-chip">{project.memory === 'internal' ? 'Internal memory' : 'External memory'}</span>
              <span className="room-chip">Keeps {project.keepCount}</span>
            </div>
          </section>
        </div>
      </div>
      <Calendar sessions={sessions} now={now} projects={projects} marked={false} onOpen={onOpen} label="Calendar" />
    </div>
  );
}

// Its sessions by day (Today, Yesterday, This week, Earlier), latest first, SHOWN at most.
export function SessionsByDay({ sessions, now, onOpen, empty, title = 'Activity' }: { sessions: Session[]; now: number; onOpen: (s: Session) => void; empty: string; title?: string }) {
  const rest = [...sessions].sort((a, b) => b.at - a.at);
  const days = new Map<string, Session[]>();
  for (const s of rest.slice(0, SHOWN)) days.set(dayOf(s.at, now), [...(days.get(dayOf(s.at, now)) ?? []), s]);
  return (
    <section aria-label={title}>
      <h2 className="project-page-h">{title}</h2>
      {!rest.length && <p className="empty muted">{empty}</p>}
      {[...days].map(([day, list]) => (
        <div key={day} className="project-day">
          <h3>{day}</h3>
          <div role="list">
            {list.map((s) => (
              <button key={s.id} role="listitem" className="project-row" onClick={() => onOpen(s)}>
                <span className={`session-dot ${s.state}`} aria-hidden="true" />
                <span className="project-row-main">
                  <span className="project-row-title">{plainTitle(s.title)}</span>
                  <span className="muted project-row-detail">{[s.agent, STATE[s.state], detailOf(s, now)].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="muted project-row-at">{timeOf(s.at, now)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {rest.length > SHOWN && <p className="muted project-more">{rest.length - SHOWN} more in its history, in the sidebar.</p>}
    </section>
  );
}
