// A room of the Agents Panel (rooms/store) as the page draws it: its box (round, where a project's is square),
// the bar over its moderator's chat, and the form that makes one or changes it: its name and box, what it
// is about, its agents (those that Can be asked), what its moderator is told besides its own, its memory
// and its limits. Deleting one is asked first; its conversations stay in the history, in no project.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { errorText } from '../../core/errors';
import { agentLabel, type AgentProfile } from '../../agents/profiles';
import { DESCRIPTION_MAX, NAME_MAX, PROJECT_COLORS, markOf } from '../../projects/store';
import { DEFAULT_LIMITS, INSTRUCTIONS_MAX, LIMIT_RANGES, saveRoom, type Room, type RoomLimits } from '../../rooms/store';
import { InlineConfirm } from '../../ui/InlineConfirm';
import { Icon } from '../../ui/chat-icons';
import { plural } from '../../core/util';

export const RoomMark = ({ room, small }: { room: Pick<Room, 'mark' | 'color'>; small?: boolean }) => (
  <span className={`project-mark room-mark${small ? ' small' : ''}`} style={{ '--project': room.color } as CSSProperties} aria-hidden="true">{room.mark}</span>
);

// Over the moderator's chat: the room's name, the faces of its moderator and agents, the Conversation ·
// Board · Both switch (children), its View menu (`view`) and Edit. Over a task's agent's chat: the way back
// to the room, and whose session it is.
export function RoomBar({ room, agents, onEdit, back, view, children }: { room: Room; agents: AgentProfile[]; onEdit: () => void; back?: { label: string; onBack: () => void }; view?: ReactNode; children?: ReactNode }) {
  const members = room.members.flatMap((id) => agents.filter((a) => a.id === id));
  const who = `${plural(members.length, 'agent')}${members.length ? `: ${members.map(agentLabel).join(', ')}` : ''}`;
  return (
    <div className="room-bar">
      {back && <button className="room-back" onClick={back.onBack} title="Back to the room's conversation"><Icon name="back" size={14} /> Room</button>}
      <RoomMark room={room} small />
      <strong className="room-bar-name">{room.name}</strong>
      {back ? <span className="room-bar-session muted">{back.label}</span> : (
        <span className="room-bar-faces" title={who} aria-label={who} role="img">
          <AgentFaces agents={members} size={20} />
        </span>
      )}
      {children}
      <span className="room-bar-end">
        {view}
        <button className="icon-button" onClick={onEdit} title="Edit the room" aria-label="Edit the room"><Icon name="settings" size={15} /></button>
      </span>
    </div>
  );
}

// Its moderator's New conversation, asked over its chat: the room starts over once the user says so; not
// while a task of it still works, waits to start or waits for them (`open`).
export function StartOverBar({ room, open, onStart, onCancel }: { room: Room; open: number; onStart: () => void; onCancel: () => void }) {
  return (
    <div className="room-start-over" role="alertdialog" aria-label="Start the room over">
      <span>
        {open
          ? `${plural(open, 'task')} of ${room.name} still ${open === 1 ? 'works or waits' : 'work or wait'}: stop ${open === 1 ? 'it' : 'them'} on the board first.`
          : `A new conversation in ${room.name}: its board is cleared. This conversation and its tasks' sessions stay in the history.`}
      </span>
      {!open && <button className="primary" onClick={onStart}>New conversation</button>}
      <button onClick={onCancel}>{open ? 'Close' : 'Cancel'}</button>
    </div>
  );
}

const LIMIT_LABELS: Record<keyof RoomLimits, [string, string, string]> = {
  replies: ['Agent replies per task, at most', 'A comment by an agent that starts another again counts; past this, comments stay in the thread and start nobody.', 'replies'],
  handovers: ['Hand-overs per message, at most', 'An agent that names another with @ in its answer starts it, up to this many times for each message of yours.', 'hand-overs'],
  hangMinutes: ['Minutes before a silent agent is hung', 'An agent that takes no step for this long is said in the channel to be silent.', 'min'],
};

// An agent as a round face: its emoji, else its name's first letter.
export const AgentFace = ({ agent, size = 24 }: { agent: Pick<AgentProfile, 'name' | 'icon'>; size?: number }) => (
  <span className="agent-face" style={{ '--face': `${size}px` } as CSSProperties} aria-hidden="true">{agent.icon || markOf(agent.name)}</span>
);
export const AgentFaces = ({ agents, size }: { agents: Pick<AgentProfile, 'name' | 'icon'>[]; size?: number }) => (
  <span className="agent-faces" aria-hidden="true">{agents.map((a, i) => <AgentFace key={i} agent={a} size={size} />)}</span>
);

// Its tools, and where it works: every site, or only its own.
const reachOf = (a: AgentProfile) => {
  const sites = Object.keys(a.sites).length;
  const where = a.onlyItsSites ? (sites ? `only its ${sites === 1 ? 'site' : `${sites} sites`}` : 'no site') : 'every site';
  return `${plural(a.tools.length, 'tool')} · ${where}`;
};

// The box's mark and colour, one button: picked, a popover with the letter or emoji and the colours.
function MarkPicker({ mark, color, fallback, onMark, onColor }: { mark: string; color: string; fallback: string; onMark: (m: string) => void; onColor: (c: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return (
    <span className="room-form-markpick" ref={box}>
      <button type="button" className="room-form-mark" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" title="Its mark and colour" aria-label="Its mark and colour">
        <RoomMark room={{ mark: mark.trim() || fallback, color }} />
      </button>
      {open && (
        <span className="room-form-markpop" role="dialog" aria-label="Its mark and colour">
          <label>Letter or emoji
            <span className="room-form-markrow"><input value={mark} placeholder={fallback} autoFocus onChange={(e) => onMark(e.target.value)} /><span className="hint">Empty: its name's first letter</span></span>
          </label>
          <span className="room-form-poplabel">Colour</span>
          <span role="radiogroup" aria-label="Colour" className="project-colors">
            {PROJECT_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={c} className="project-color room-color" style={{ '--project': c } as CSSProperties} onClick={() => onColor(c)} />
            ))}
          </span>
        </span>
      )}
    </span>
  );
}

type Show = 'all' | 'chosen' | 'others';

// agents: every agent (agentStore); those that Can be asked and are switched on may be in the room.
// `onDelete`: deletes it, its rows in the page stopped first (`working`: how many of them run or wait for the user).
export function RoomForm({ room, agents, working = 0, onDelete, onDone }: { room?: Room; agents: AgentProfile[]; working?: number; onDelete: (room: Room) => Promise<void>; onDone: (saved?: Room, deleted?: boolean) => void }) {
  const [name, setName] = useState(room?.name ?? '');
  const [mark, setMark] = useState(room?.mark ?? '');
  const [color, setColor] = useState<string>(room?.color ?? PROJECT_COLORS[1]);
  const [description, setDescription] = useState(room?.description ?? '');
  const [memory, setMemory] = useState(room?.memory);
  const [members, setMembers] = useState<string[]>(room?.members ?? []);
  const [instructions, setInstructions] = useState(room?.moderatorInstructions ?? '');
  const [limits, setLimits] = useState<Record<keyof RoomLimits, string>>(() => {
    const l = room?.limits ?? DEFAULT_LIMITS;
    return { replies: String(l.replies), handovers: String(l.handovers), hangMinutes: String(l.hangMinutes) };
  });
  const [find, setFind] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [error, setError] = useState('');
  const askable = agents.filter((a) => a.enabled && a.canBeAsked);
  const gone = members.filter((id) => !askable.some((a) => a.id === id)); // removed, off, or no longer Can be asked
  const chosen = members.flatMap((id) => askable.filter((a) => a.id === id));
  const limitOk = (k: keyof RoomLimits) => {
    const n = Number(limits[k]);
    return Number.isInteger(n) && n >= LIMIT_RANGES[k][0] && n <= LIMIT_RANGES[k][1];
  };
  const keys = Object.keys(LIMIT_LABELS) as (keyof RoomLimits)[];
  const limitsOk = keys.every(limitOk);
  const [rulesOpen, setRulesOpen] = useState(false);
  const valid = !!name.trim() && limitsOk;
  const toggle = (id: string, on: boolean) => setMembers((m) => (on ? [...m, id] : m.filter((x) => x !== id)));
  const needle = find.trim().toLowerCase();
  const listed = askable.filter((a) => (show === 'all' || members.includes(a.id) === (show === 'chosen')) && (!needle || `${a.name} ${a.description}`.toLowerCase().includes(needle)));
  const fallback = name.trim() ? markOf(name) : 'A';
  const rulesSummary = [instructions.trim() && 'Picking note', memory === 'internal' ? 'Internal memory' : 'External memory', ...keys.map((k) => `${limits[k]} ${LIMIT_LABELS[k][2]}`)].filter(Boolean).join(' · ');
  const save = () => {
    setError('');
    const numbers = { replies: Number(limits.replies), handovers: Number(limits.handovers), hangMinutes: Number(limits.hangMinutes) };
    saveRoom({ ...room, name, mark, color, description, memory, members: members.filter((id) => !gone.includes(id)), moderatorInstructions: instructions, limits: numbers })
      .then((saved) => onDone(saved), (e: unknown) => setError(errorText(e)));
  };
  return (
    <form className="room-form" aria-label={room ? `Edit ${room.name}` : 'New room'} onSubmit={(e) => { e.preventDefault(); if (valid) save(); }}>
      <div className="room-form-body">
        <h2>{room ? 'Edit room' : 'New room'}</h2>
        <div className="room-form-hero">
          <MarkPicker mark={mark} color={color} fallback={fallback} onMark={setMark} onColor={setColor} />
          <div className="room-form-hero-main">
            <input className="room-form-name" aria-label="Name" placeholder="Name the room" value={name} maxLength={NAME_MAX} autoFocus onChange={(e) => setName(e.target.value)} />
            <textarea rows={3} aria-label="What it is about" value={description} maxLength={DESCRIPTION_MAX} placeholder="What it is about: what this room works on" onChange={(e) => setDescription(e.target.value)} />
            <span className="hint">Whoever picks the agent that answers is told the room's name and this; the agents are told its name.</span>
          </div>
        </div>
        <section className="room-form-agents" aria-label="Agents">
          <div className="room-form-agents-head">
            <h3>Agents</h3>
            <span className="room-form-count"><b>{chosen.length}</b> of {askable.length} chosen</span>
            {chosen.length > 0 && <AgentFaces agents={chosen} size={20} />}
            <span className="hint room-form-moderator">Name one with @, or let the room pick</span>
          </div>
          {gone.length > 0 && <p className="room-form-gone" role="status">{gone.length === 1 ? 'One agent' : `${gone.length} agents`} of the room can no longer be asked, and will leave it when you save.</p>}
          {askable.length === 0 ? (
            <span className="hint">No agent can be asked: switch on Can be asked on one in Settings → Agents.</span>
          ) : (
            <>
              <div className="room-form-tools">
                <label className="room-form-find"><Icon name="search" size={13} /><input type="search" aria-label="Find an agent" placeholder="Find an agent by name or what it does" value={find} onChange={(e) => setFind(e.target.value)} /></label>
                <span className="room-form-show" role="radiogroup" aria-label="Show">
                  {(['all', 'chosen', 'others'] as Show[]).map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={show === s} onClick={() => setShow(s)}>{s === 'all' ? 'All' : s === 'chosen' ? 'Chosen' : 'Others'}</button>
                  ))}
                </span>
              </div>
              <div className="room-form-cards">
                {listed.map((a) => {
                  const on = members.includes(a.id);
                  return (
                    <label key={a.id} className={`room-agent-card${on ? ' on' : ''}`}>
                      <span className="room-agent-card-head">
                        <AgentFace agent={a} />
                        <b>{a.name}</b>
                        <input type="checkbox" checked={on} onChange={(e) => toggle(a.id, e.target.checked)} />
                      </span>
                      {a.description.trim() && <span className="room-agent-card-text" title={a.description.trim()}>{a.description.trim()}</span>}
                      <span className="room-agent-card-meta">{reachOf(a)}</span>
                    </label>
                  );
                })}
                {listed.length === 0 && <p className="hint">{needle ? 'No agent matches.' : show === 'chosen' ? 'None chosen yet.' : 'Every agent is chosen.'}</p>}
              </div>
            </>
          )}
          <span className="hint">Those that Can be asked (Settings → Agents). Each works with its own model, tools and sites, and asks you before acting as in any chat.</span>
        </section>
        <details className="room-form-rules" open={rulesOpen || !limitsOk} onToggle={(e) => setRulesOpen(e.currentTarget.open)}>
          <summary><Icon name="chevron" size={13} /><b>Who answers, memory and limits</b><span className="room-form-rules-sum">{rulesSummary}</span></summary>
          <div className="room-form-rules-body">
            <label>How to pick who answers when you name nobody
              <textarea rows={2} value={instructions} maxLength={INSTRUCTIONS_MAX} placeholder="e.g. Prefer Research for anything read-only" onChange={(e) => setInstructions(e.target.value)} />
              <span className="hint">The room's moderator, a model that does no page work, reads this and picks. Its own model is chosen in View → Moderator's chat.</span>
            </label>
            <fieldset>
              <legend>Memory</legend>
              <label className="check">
                <input type="radio" name="room-memory" checked={memory !== 'internal'} onChange={() => setMemory(undefined)} />
                External memory: the room sees its own items and those of outside, its own first
              </label>
              <label className="check">
                <input type="radio" name="room-memory" checked={memory === 'internal'} onChange={() => setMemory('internal')} />
                Internal memory: the room sees only the items saved in it
              </label>
            </fieldset>
            <fieldset className="room-form-limits">
              <legend>Limits</legend>
              {keys.map((k) => (
                <label key={k} className="room-form-limit">
                  <input type="number" min={LIMIT_RANGES[k][0]} max={LIMIT_RANGES[k][1]} value={limits[k]} aria-invalid={!limitOk(k) || undefined} onChange={(e) => setLimits((l) => ({ ...l, [k]: e.target.value }))} />
                  <span>{LIMIT_LABELS[k][0]}<span className="hint">{LIMIT_LABELS[k][1]}</span></span>
                </label>
              ))}
            </fieldset>
          </div>
        </details>
        {error && <div className="msg error" role="alert">{error}</div>}
      </div>
      <div className="room-form-foot">
        {room && (
          <InlineConfirm question={`Delete this room?${working ? ` Its ${working === 1 ? 'agent at work is' : `${working} agents at work are`} stopped.` : ''} Its conversations stay in the history.`} onConfirm={() => onDelete(room).then(() => onDone(undefined, true), (e: unknown) => setError(errorText(e)))}>
            {(ask) => <button type="button" className="danger" onClick={ask}>Delete room</button>}
          </InlineConfirm>
        )}
        <span className="room-form-spacer" />
        <button type="button" onClick={() => onDone()}>Cancel</button>
        <button type="submit" className="primary" disabled={!valid}>{room ? 'Save' : 'Create'}</button>
      </div>
    </form>
  );
}
