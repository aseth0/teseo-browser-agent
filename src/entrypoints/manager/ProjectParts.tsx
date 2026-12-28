// A project of the Agents Panel as the page draws it: its box (its letter or emoji on its colour), the bar
// over its sessions' chats and its Calendar, and the form that makes one or changes it (its name, its box, its agent, how many conversations it keeps), shown where
// the chats are. Deleting one is asked first; its conversations stay in the history, in no project.
import { useState, type CSSProperties } from 'react';
import { Icon } from '../../ui/chat-icons';
import { errorText } from '../../core/errors';
import { DEFAULT_AGENT_ID } from '../../agents/builtins';
import { agentLabel, type AgentProfile } from '../../agents/profiles';
import { DEFAULT_KEEP, DESCRIPTION_MAX, NAME_MAX, PROJECT_COLORS, deleteProject, markOf, saveProject, type Project } from '../../projects/store';
import { InlineConfirm } from '../../ui/InlineConfirm';

export const ProjectMark = ({ project, small }: { project: Pick<Project, 'mark' | 'color'>; small?: boolean }) => (
  <span className={`project-mark${small ? ' small' : ''}`} style={{ '--project': project.color } as CSSProperties} aria-hidden="true">{project.mark}</span>
);

// Over the project's panel: its name, what it is set to (its agent, its memory, how many it keeps), New
// session in it and Edit. Over the chat of one of its sessions: the way back to its panel, and the session.
export function ProjectBar({ project, agent, session, onBack, onNew, onEdit }: { project: Project; agent: string; session?: string; onBack: () => void; onNew: () => void; onEdit: () => void }) {
  if (session !== undefined) {
    return (
      <div className="room-bar project-bar">
        <button className="project-back" onClick={onBack} title={`Back to ${project.name}`} aria-label={`Back to ${project.name}`}><ProjectMark project={project} small /> <b>{project.name}</b></button>
        <Icon name="chevron" size={12} />
        <span className="room-bar-session">{session}</span>
      </div>
    );
  }
  return (
    <div className="room-bar project-bar">
      <ProjectMark project={project} small />
      <strong className="room-bar-name">{project.name}</strong>
      <span className="room-chip" title="A project: its sessions, its memory and its agent">Project</span>
      <span className="project-facts">
        <span className="room-chip" title="The agent its sessions start with">{agent} by default</span>
        <span className="room-chip" title="What memory its sessions see">{project.memory === 'internal' ? 'Internal memory' : 'External memory'}</span>
        <span className="room-chip" title="Its latest conversations kept">Keeps {project.keepCount}</span>
      </span>
      <button className="primary project-new" onClick={onNew}><Icon name="newChat" size={13} /> New session</button>
      <button className="icon-button" onClick={onEdit} title="Edit the project" aria-label="Edit the project"><Icon name="settings" size={15} /></button>
    </div>
  );
}

// agents: those a chat can start with, Browser among them (the sessions' agent when none is chosen).
export function ProjectForm({ project, agents, onDone }: { project?: Project; agents: AgentProfile[]; onDone: (saved?: Project, deleted?: boolean) => void }) {
  const [name, setName] = useState(project?.name ?? '');
  const [mark, setMark] = useState(project?.mark ?? '');
  const [color, setColor] = useState<string>(project?.color ?? PROJECT_COLORS[0]);
  const [keep, setKeep] = useState(String(project?.keepCount ?? DEFAULT_KEEP));
  const [description, setDescription] = useState(project?.description ?? '');
  const [memory, setMemory] = useState(project?.memory);
  const [agentId, setAgentId] = useState(project?.agentId ?? DEFAULT_AGENT_ID);
  const [error, setError] = useState('');
  const gone = !agents.some((a) => a.id === agentId); // deleted or switched off since: its sessions start with Browser
  const keepCount = Number(keep);
  const valid = !!name.trim() && Number.isInteger(keepCount) && keepCount >= 1;
  const save = () => {
    setError('');
    saveProject({ ...project, name, mark, color, keepCount, description, memory, agentId: agentId === DEFAULT_AGENT_ID ? undefined : agentId }).then((saved) => onDone(saved), (e: unknown) => setError(errorText(e)));
  };
  return (
    <form className="project-form" aria-label={project ? `Edit ${project.name}` : 'New project'} onSubmit={(e) => { e.preventDefault(); if (valid) save(); }}>
      <h2>{project ? 'Edit project' : 'New project'}</h2>
      <p className="hint">A project gathers the sessions of one piece of work. A session started in it, and what it saves in the history, is of the project.</p>
      <label>Name<input value={name} maxLength={NAME_MAX} autoFocus onChange={(e) => setName(e.target.value)} /></label>
      <div className="project-form-box">
        <label>Letter or emoji<input className="project-form-mark" value={mark} placeholder={name.trim() ? markOf(name) : 'A'} onChange={(e) => setMark(e.target.value)} /></label>
        <div role="radiogroup" aria-label="Colour" className="project-colors">
          {PROJECT_COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={c} className="project-color" style={{ '--project': c } as CSSProperties} onClick={() => setColor(c)} />
          ))}
        </div>
        <ProjectMark project={{ mark: mark.trim() || (name.trim() ? markOf(name) : 'A'), color }} />
      </div>
      <label>Description
        <textarea rows={3} value={description} maxLength={DESCRIPTION_MAX} placeholder="What this project is about" onChange={(e) => setDescription(e.target.value)} />
        <span className="hint">The model is told the project's name and this in every session of the project.</span>
      </label>
      <fieldset className="project-form-memory">
        <legend>Memory</legend>
        <label className="check">
          <input type="radio" name="project-memory" checked={memory !== 'internal'} onChange={() => setMemory(undefined)} />
          External memory: its sessions see the project's items and those of outside, the project's first
        </label>
        <label className="check">
          <input type="radio" name="project-memory" checked={memory === 'internal'} onChange={() => setMemory('internal')} />
          Internal memory: its sessions see only the items saved in the project
        </label>
        <span className="hint">Either way, what a session of the project saves to memory is marked with the project.</span>
      </fieldset>
      <label>Default agent
        <select value={agentId} onChange={(e) => setAgentId(e.target.value)}>
          {gone && <option value={agentId}>An agent no longer there</option>}
          {agents.map((a) => <option key={a.id} value={a.id}>{agentLabel(a)}</option>)}
        </select>
        <span className="hint">A session started in the project begins with it; its chat can still pick another.</span>
      </label>
      <label>Conversations kept
        <span className="project-form-keep"><input type="number" min={1} value={keep} onChange={(e) => setKeep(e.target.value)} />
          <span className="hint">Its latest ones; older ones are deleted, pinned ones never. Apart from Settings → History.</span></span>
      </label>
      {error && <div className="msg error" role="alert">{error}</div>}
      <div className="project-form-actions">
        {project && (
          <InlineConfirm question="Delete this project? Its conversations stay in the history." onConfirm={() => deleteProject(project.id).then(() => onDone(undefined, true), (e: unknown) => setError(errorText(e)))}>
            {(ask) => <button type="button" className="danger" onClick={ask}>Delete project</button>}
          </InlineConfirm>
        )}
        <button type="button" onClick={() => onDone()}>Cancel</button>
        <button type="submit" className="primary" disabled={!valid}>{project ? 'Save' : 'Create'}</button>
      </div>
    </form>
  );
}
