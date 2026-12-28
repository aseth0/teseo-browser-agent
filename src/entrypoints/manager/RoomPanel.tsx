// A room's Panel, its own page as a project has (ProjectPage): a cover in its colour with its box, its name and
// what it is about; a box to write to its moderator (sent to its chat, as a message of the user's); then what
// needs you (a task's agent asking, answered here, or a task blocked), its tasks of now, and its conversations by
// day; beside them, the agents of the room: the moderator and each agent, what it is on and how far, with its
// memory and what it is set to; then its calendar. Open shows a task's session; Edit opens its form.
import { useState, type CSSProperties, type FormEvent } from 'react';
import type { AgentProfile } from '../../agents/profiles';
import type { MemoryItem } from '../../memory/store';
import { isSettled, type Board, type RoomTask } from '../../rooms/board';
import { roomAgents } from '../../rooms/moderator';
import type { Room } from '../../rooms/store';
import { type Row } from '../../manager/rows';
import type { CardAnswer } from '../../manager/protocol';
import type { Session } from '../../manager/sessions';
import type { Project } from '../../projects/store';
import { Icon } from '../../ui/chat-icons';
import type { Confirmation } from '../sidepanel/agent-state';
import { AskingCards } from '../sidepanel/started-under';
import { Calendar } from './Calendar';
import { SessionsByDay } from './ProjectPage';
import { STATE_LABEL, RoomDots, taskShown, tasksNow } from './RoomBoard';
import { AgentFace, RoomMark } from './RoomParts';
import { ProjectMemory } from './ScopeMemory';
import { plural } from '../../core/util';


interface Props {
  room: Room;
  board?: Board;
  rows: Row[];
  agents: AgentProfile[];
  moderator?: Row; // its row, when open in the page
  sessions: Session[]; // its conversations, their tasks' sessions under them
  now: number;
  memory: MemoryItem[]; // its own
  projects: readonly Project[];
  cards: Record<string, Confirmation[]>;
  onAnswer: (row: string, answer: CardAnswer) => void;
  onOpenRow: (key: string) => void;
  onOpen: (s: Session) => void;
  onSay: (text: string) => void;
  onEdit: () => void;
}

// An agent's task now: the first not settled, else its latest.
const taskNow = (tasks: RoomTask[]) => tasks.find((t) => !isSettled(t)) ?? tasks.at(-1);

export function RoomPanel({ room, board, rows, agents, moderator, sessions, now, memory, projects, cards, onAnswer, onOpenRow, onOpen, onSay, onEdit }: Props) {
  const [text, setText] = useState('');
  const tasks = tasksNow(board);
  const shown = (t: RoomTask) => taskShown(t, rows);
  const rowOf = (t: RoomTask) => (t.row ? rows.find((r) => r.key === t.row) : undefined);
  const modAsks = moderator && moderator.status?.state === 'waiting' ? cards[moderator.key] ?? [] : [];
  const members = roomAgents(room, agents);
  const needs = tasks.filter((t) => ['waiting', 'blocked'].includes(shown(t)));
  const done = tasks.filter((t) => t.state === 'done').length;
  const say = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSay(text.trim());
    setText('');
  };
  const open = (t: RoomTask) => t.row && <button className="link-button" onClick={() => onOpenRow(t.row!)} title={`${t.agentName}'s session for #${t.n}`}>Open</button>;
  return (
    <div className="overview project-page room-panel" style={{ '--project': room.color } as CSSProperties} role="region" aria-label="Panel">
      <div className="project-cover" aria-hidden="true"><RoomMark room={room} /></div>
      <div className="project-page-head">
        <div>
          <h1>{room.name}</h1>
          {room.description?.trim() && <p className="muted">{room.description}</p>}
        </div>
        <button className="icon-button" onClick={onEdit} title="Edit the room" aria-label="Edit the room"><Icon name="settings" size={16} /></button>
      </div>
      <form className="project-start" onSubmit={say} aria-label={`Write to ${room.name}`}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${room.name}, @ to name an agent`} aria-label="Your message" disabled={!moderator} />
        <button className="primary" type="submit" disabled={!moderator || !text.trim()}>Send</button>
      </form>
      <div className="project-page-cols">
        <div className="project-activity">
          {(needs.length > 0 || modAsks.length > 0) && (
            <section className="overview-needs" aria-label="Needs you">
              <h2 className="overview-working-head"><span className="session-dot waiting" aria-hidden="true" />Needs you<span className="overview-working-count">{needs.length + (modAsks.length ? 1 : 0)}</span></h2>
              <div className="overview-cards">
                {modAsks.length > 0 && moderator && (
                  <div className="room-need-card">
                    <div className="room-need-head"><AgentFace agent={{ name: room.name, icon: room.mark }} size={22} /><b>{room.name}</b></div>
                    <AskingCards agent={room.name} confirmations={modAsks} send={(a) => onAnswer(moderator.key, a)} head={false} />
                  </div>
                )}
                {needs.map((t) => {
                  const row = rowOf(t);
                  const asks = row && shown(t) === 'waiting' ? cards[row.key] ?? [] : [];
                  return (
                    <div key={t.n} className="room-need-card" aria-label={`#${t.n} ${t.title}`}>
                      <div className="room-need-head"><b>{t.agentName}</b><span className="muted">#{t.n} {t.title}</span><span className="spacer" />{open(t)}</div>
                      {shown(t) === 'blocked' && <p className="room-tile-why">{t.reason ?? 'Blocked'}</p>}
                      {asks.length > 0 && row && <AskingCards agent={t.agentName} confirmations={asks} send={(a) => onAnswer(row.key, a)} head={false} />}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          <section aria-label="Tasks">
            <h2 className="project-page-h room-panel-h">Tasks<span className="spacer" />{tasks.length > 0 && <span className="muted room-panel-count"><RoomDots board={board} rows={rows} /> {done}/{tasks.length} done</span>}</h2>
            {!tasks.length && <p className="empty muted">Nothing asked yet: write above, naming an agent with @ or letting the room pick who answers.</p>}
            <div role="list">
              {tasks.map((t) => (
                <div key={t.n} role="listitem" className="project-row room-task-row">
                  <span className={`room-dot is-${shown(t)}`} aria-hidden="true" />
                  <span className="project-row-main">
                    <span className="project-row-title"><span className="muted">#{t.n}</span> {t.title}</span>
                    <span className="muted project-row-detail">{t.agentName} · {STATE_LABEL[shown(t)]}</span>
                  </span>
                  {open(t)}
                </div>
              ))}
            </div>
          </section>
          <SessionsByDay sessions={sessions} now={now} onOpen={onOpen} title="Conversations" empty="No conversation yet: write above to start the first." />
        </div>
        <div className="project-side">
          <section className="overview-working room-agents" aria-label="Agents">
            <h2 className="overview-working-head">Agents<span className="overview-working-count">{members.length}</span></h2>
            <ul className="room-agent-list">
              {members.map((a) => {
                const mine = tasks.filter((t) => t.agentId === a.id);
                const t = taskNow(mine);
                const s = t && shown(t);
                const run = t && s === 'working' ? rowOf(t)?.status : undefined;
                return (
                  <li key={a.id} className={`room-agent-item is-${s ?? 'free'}`} aria-label={a.name}>
                    <AgentFace agent={a} size={28} />
                    <span className="room-agent-main">
                      <span className="room-agent-name"><b>{a.name}</b><span className="muted">{s ? STATE_LABEL[s] : 'Free'}</span>{t && <><span className="spacer" />{open(t)}</>}</span>
                      <span className="muted room-agent-now">{t ? `#${t.n} ${t.title}` : a.description.trim() || 'No task yet'}</span>
                      {run && run.maxSteps > 0 && (
                        <>
                          <span className="room-tile-progress" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((run.step / run.maxSteps) * 100))}%` }} /></span>
                          <span className="muted room-agent-now">{[run.lastTool, `step ${run.step}/${run.maxSteps}`].filter(Boolean).join(' · ')}</span>
                        </>
                      )}
                      {mine.length > 0 && <span className="muted room-agent-now">{plural(mine.length, 'task')} · {mine.filter((x) => x.state === 'done').length} done</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            {!members.length && <p className="empty muted">No agent in the room yet: <button className="link-button" onClick={onEdit}>add some</button>.</p>}
          </section>
          <ProjectMemory items={memory} internal={room.memory === 'internal'} />
          <section className="overview-working" aria-label="Set to">
            <h2 className="overview-working-head">Set to<span className="spacer" /><button className="link-button" onClick={onEdit}>Edit</button></h2>
            <div className="project-chips">
              <span className="room-chip">{room.memory === 'internal' ? 'Internal memory' : 'External memory'}</span>
              <span className="room-chip" title="Times a comment may wake an agent whose task ended">Replies {room.limits.replies}</span>
              <span className="room-chip" title="Times agents may hand over to one another for each message of yours">Hand-overs {room.limits.handovers}</span>
            </div>
          </section>
        </div>
      </div>
      <Calendar sessions={sessions} now={now} projects={projects} marked={false} onOpen={onOpen} label="Calendar" />
    </div>
  );
}
