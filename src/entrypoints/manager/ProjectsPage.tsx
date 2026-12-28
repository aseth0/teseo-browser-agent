// The Agents Panel's Projects page (the sidebar's Projects): every project, a card each, in two groups. The
// active ones are those the sidebar's Projects section lists; the others keep their sessions, memory and
// settings, and are only out of the sidebar. Each card opens its project, switches it between the two and
// edits it. Nothing of it reaches the model.
import type { Project } from '../../projects/store';
import { Icon } from '../../ui/chat-icons';
import { ProjectMark } from './ProjectParts';
import { plural } from '../../core/util';

interface Props {
  projects: Project[];
  count: (id: string) => number; // its sessions (of the page and saved)
  needs: (id: string) => number; // of them, those that need you
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onNew: () => void;
  onActive: (id: string, active: boolean) => void;
}

export function ProjectsPage({ projects, count, needs, onOpen, onEdit, onNew, onActive }: Props) {
  const active = projects.filter((p) => !p.inactive);
  const others = projects.filter((p) => p.inactive);
  const card = (p: Project) => {
    const n = needs(p.id);
    const c = count(p.id);
    return (
      <li key={p.id} className={p.inactive ? 'off' : undefined} aria-label={p.name}>
        <div className="projects-page-head">
          <ProjectMark project={p} small />
          <button className="link-button projects-page-name" onClick={() => onOpen(p.id)} title={`Open ${p.name}`}>{p.name}</button>
          <span className="spacer" />
          {n > 0 && <span className="manager-badge" title={`${n} ${n === 1 ? 'needs' : 'need'} you`}>{n}</span>}
          <button className="icon-button" onClick={() => onEdit(p.id)} title={`Edit ${p.name}`} aria-label={`Edit ${p.name}`}><Icon name="rename" size={13} /></button>
        </div>
        {p.description?.trim() && <p className="muted projects-page-about">{p.description}</p>}
        <div className="projects-page-foot">
          <span className="muted">{c ? plural(c, 'session') : 'No sessions yet'}</span>
          <span className="spacer" />
          <button onClick={() => onActive(p.id, !!p.inactive)} title={p.inactive ? 'Listed in the sidebar again' : 'Out of the sidebar; nothing of it is lost'}>
            {p.inactive ? 'Make active' : 'Make not active'}
          </button>
        </div>
      </li>
    );
  };
  const group = (name: string, list: Project[], empty: string) => (
    <section className="overview-working projects-page-group" aria-label={name}>
      <h2 className="overview-working-head">{name}<span className="overview-working-count">{list.length || ''}</span></h2>
      {list.length ? <ul className="projects-page-cards">{list.map(card)}</ul> : <p className="empty muted">{empty}</p>}
    </section>
  );
  return (
    <div className="overview manager-projects-page">
      <div className="projects-page-top">
        <h1><Icon name="folder" size={16} /> Projects</h1>
        <span className="spacer" />
        <button className="primary" onClick={onNew}><Icon name="newChat" size={13} /> New project</button>
      </div>
      {!projects.length ? <p className="empty muted">No projects yet: a project keeps sessions, memory and an agent of its own together.</p> : (
        <>
          {group('Active', active, 'None active: those below are out of the sidebar.')}
          {group('Not active', others, 'None: every project is in the sidebar.')}
        </>
      )}
    </div>
  );
}
