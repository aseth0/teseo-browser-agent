// The Agents Panel's sidebar, at the page's left edge: in its head the page's name, which leads Home (the
// overview; with how many need you), search and New (a session, a project or a room); then
// New session (Home, the caret in its box: StartBox), Search (the page's search box: SearchPalette), Scheduled (with how many wait for you: ScheduledPage),
// Projects (every project, active or not), MCP and More
// (unfolded: History, its page); then Current (`current`: the sessions open in the page; its head says how many, or how many are unread), the active projects, and
// the rooms, each a section of its own (folded as left, in this browser; the last two, with none, have one line
// that makes the first). The project or room open has its sessions under it (`children`: the list). Its foot folds
// it and opens Settings. Folded, a narrow strip keeps unfolding it, New session, Search, Scheduled, Home (with how many
// need you), Projects, MCP, History and Settings.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Project } from '../../projects/store';
import type { Room } from '../../rooms/store';
import type { Board } from '../../rooms/board';
import type { Row } from '../../manager/rows';
import { useDismiss } from '../../ui/MenuButton';
import { Icon } from '../../ui/chat-icons';
import { openOptions } from '../../ui/open-options';
import { ProjectMark } from './ProjectParts';
import { RoomMark } from './RoomParts';
import { RoomDots, needYou } from './RoomBoard';

// What the sidebar marks as picked: Home, the Calendar, a project or a room (none: a session shown of none).
export type Picked = { kind: 'home' | 'projects' | 'mcp' | 'history' | 'scheduled' } | { kind: 'project' | 'room'; id: string } | undefined;

export interface SidebarProps {
  width: number;
  shown: boolean;
  onShown: (shown: boolean) => void;
  picked: Picked;
  need: number; // how many sessions, room tasks and scheduled tasks need you, of every project
  scheduledNeed: number; // the scheduled tasks that wait for you
  projects: readonly Project[];
  projectNeeds: (id: string) => number;
  projectCount: (id: string) => number;
  rooms: readonly Room[];
  boards: Record<string, Board | undefined>;
  rows: Row[];
  open: string | undefined; // the project or room whose sessions are listed under it
  current: ReactNode; // over the projects: the sessions open in the page, by what each needs
  currentCount: number; // how many those are
  currentUnread: number; // and how many of them are unread
  searching: boolean;
  query: string;
  onSearching: (on: boolean) => void;
  onQuery: (q: string) => void;
  note: ReactNode; // what could not be done, over the list
  onHome: () => void;
  onSearch: () => void; // the search box over the page
  onScheduled: () => void;
  onProjects: () => void;
  onMcp: () => void;
  onHistory: () => void; // the History's page, under More
  onProject: (id: string) => void;
  onRoom: (room: Room) => void;
  onEditProject: (id: string) => void;
  onEditRoom: (id: string) => void;
  onNewSession: () => void; // to Home's box
  onNewProject: () => void;
  onNewRoom: () => void;
  children: ReactNode;
}

const SECTIONS_KEY = 'manager:sections';
function useSections(): [Record<string, boolean>, (id: string, open: boolean) => void] {
  const [folds, setFolds] = useState<Record<string, boolean>>(() => {
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? '{}');
      return kept && typeof kept === 'object' ? (kept as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const set = (id: string, open: boolean) => {
    const next = { ...folds, [id]: open };
    setFolds(next);
    try {
      localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
    } catch {
      // kept for this visit only
    }
  };
  return [folds, set];
}

const needsTitle = (name: string, n: number) => (n ? `${name}: ${n} ${n === 1 ? 'needs' : 'need'} you` : name);

// New: a session, a project or a room, from one button in the sidebar's head.
function NewMenu({ onSession, onProject, onRoom }: { onSession: () => void; onProject: () => void; onRoom: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, () => setOpen(false));
  const pick = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  return (
    <div className="manager-new" ref={ref}>
      <button className="primary manager-new-button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title="New session, project or room"><Icon name="newChat" size={14} /> New</button>
      {open && (
        <div className="split-menu" role="menu" aria-label="New">
          <button role="menuitem" onClick={pick(onSession)}>New session</button>
          <button role="menuitem" onClick={pick(onProject)}>New project</button>
          <button role="menuitem" onClick={pick(onRoom)}>New room</button>
        </div>
      )}
    </div>
  );
}

export function Sidebar(p: SidebarProps) {
  const [sections, setSection] = useSections();
  const is = (kind: string, id?: string) => !!p.picked && p.picked.kind === kind && (!id || ('id' in p.picked && p.picked.id === id));
  // The one entry whose sessions are listed under it: the project or room open. Clicked again, it folds;
  // picking another entry unfolds that one.
  const openKey = p.open;
  const [folded, setFolded] = useState<string>();
  useEffect(() => setFolded((f) => (f === openKey ? f : undefined)), [openKey]);
  const unfolded = (key: string) => openKey === key && folded !== key;
  // A click on an entry: it is picked, and folds or unfolds when it already was the one picked and open.
  const toggle = (key: string, current: boolean, go: () => void) => () => {
    if (current && openKey === key) setFolded(folded === key ? undefined : key);
    go();
  };
  if (!p.shown) {
    return (
      <nav className="manager-rail" aria-label="Agents Panel">
        <button className="icon-button" onClick={() => p.onShown(true)} title="Show the sidebar" aria-label="Show the sidebar" aria-expanded={false}><Icon name="panelLeft" size={16} /></button>
        <button className="icon-button" onClick={p.onNewSession} title="New session" aria-label="New session"><Icon name="newChat" size={16} /></button>
        <button className="icon-button" onClick={p.onSearch} title="Search" aria-label="Search" aria-haspopup="dialog"><Icon name="search" size={16} /></button>
        <button className="icon-button manager-rail-home" onClick={p.onScheduled} title={needsTitle('Scheduled', p.scheduledNeed)} aria-label="Scheduled" aria-current={is('scheduled') || undefined}>
          <Icon name="scheduled" size={16} />{p.scheduledNeed > 0 && <span className="manager-rail-badge">{p.scheduledNeed}</span>}
        </button>
        <button className="icon-button manager-rail-home" onClick={p.onHome} title={needsTitle('Home', p.need)} aria-label="Home" aria-current={is('home') || undefined}>
          <Icon name="home" size={16} />{p.need > 0 && <span className="manager-rail-badge">{p.need}</span>}
        </button>
        <button className="icon-button" onClick={p.onProjects} title="Projects" aria-label="Projects" aria-current={is('projects') || undefined}><Icon name="folder" size={16} /></button>
        <button className="icon-button" onClick={p.onMcp} title="MCP servers" aria-label="MCP" aria-current={is('mcp') || undefined}><Icon name="mcp" size={16} /></button>
        <button className="icon-button" onClick={p.onHistory} title="History" aria-label="History" aria-current={is('history') || undefined}><Icon name="history" size={16} /></button>
        <button className="icon-button manager-rail-end" onClick={() => void openOptions()} title="Settings" aria-label="Settings"><Icon name="settings" size={16} /></button>
        {p.note && <span className="manager-rail-note" role="status">!</span>}
      </nav>
    );
  }
  // On a project's or a room's row, while the pointer is over it or it has the focus: its form.
  const editButton = (label: string, onClick: () => void) => (
    <button className="icon-button manager-nav-edit" onClick={onClick} title={label} aria-label={label}><Icon name="rename" size={13} /></button>
  );
  // A section, shown with none in it too: then one line that makes the first.
  const section = (id: string, name: string, icon: 'folder' | 'agents', items: ReactNode[], first: { label: string; onClick: () => void }) => {
    const open = sections[id] ?? true;
    return (
      <section className="manager-section" aria-label={name}>
        <div className="manager-section-head">
          <button className="manager-section-fold" aria-expanded={open} onClick={() => setSection(id, !open)}><Icon name="chevron" size={12} /><Icon name={icon} size={13} /><span>{name}</span></button>
          <button className="icon-button" disabled title={`Filter the ${name.toLowerCase()}: not yet`} aria-label={`Filter the ${name.toLowerCase()}`}><Icon name="filter" size={13} /></button>
          <button className="icon-button" onClick={first.onClick} title={first.label} aria-label={first.label}><Icon name="newChat" size={13} /></button>
        </div>
        {open && (
          <div className="manager-section-body">
            {items.length ? items : <button className="manager-nav-item manager-nav-first" onClick={first.onClick}><Icon name="newChat" size={13} /><span className="manager-nav-name">{first.label}</span></button>}
          </div>
        )}
      </section>
    );
  };
  const currentOpen = sections.current ?? true;
  // More, in the menu: folded until asked for, and unfolded while one of its pages is the one shown.
  const moreOpen = (sections.more ?? false) || is('history');
  const openName = p.open === undefined ? '' : (p.projects.find((x) => x.id === p.open) ?? p.rooms.find((x) => x.id === p.open))?.name ?? '';
  const kids = <div className="manager-kids" role="group" aria-label={`Sessions of ${openName}`}>{p.children}</div>;
  return (
    <div className="manager-side" style={{ width: p.width }}>
      <header className="manager-head">
        <h1><button className="manager-home" onClick={p.onHome} aria-current={is('home') || undefined} title={needsTitle('Home', p.need)} aria-label="Home">Agents Panel{p.need > 0 && <span className="manager-badge">{p.need}</span>}</button></h1>
        <button className="icon-button" onClick={() => p.onSearching(!p.searching)} title="Search sessions" aria-label="Search sessions" aria-expanded={p.searching}><Icon name="search" size={15} /></button>
        <NewMenu onSession={p.onNewSession} onProject={p.onNewProject} onRoom={p.onNewRoom} />
      </header>
      {p.searching && (
        <div className="manager-tools">
          <input type="search" className="manager-search" placeholder="Search sessions" aria-label="Search" autoFocus value={p.query} onChange={(e) => p.onQuery(e.target.value)} />
        </div>
      )}
      {p.note}
      <div className="manager-list">
        <nav className="manager-nav" aria-label="Agents Panel">
          <button className="manager-nav-item" onClick={p.onNewSession}><Icon name="newChat" size={15} /><span className="manager-nav-name">New session</span></button>
          <button className="manager-nav-item" onClick={p.onSearch} aria-haspopup="dialog"><Icon name="search" size={15} /><span className="manager-nav-name">Search</span></button>
          <button className="manager-nav-item" onClick={p.onScheduled} aria-current={is('scheduled') || undefined} title={needsTitle('Scheduled', p.scheduledNeed)}><Icon name="scheduled" size={15} /><span className="manager-nav-name">Scheduled</span>{p.scheduledNeed > 0 && <span className="manager-badge">{p.scheduledNeed}</span>}</button>
          <button className="manager-nav-item" onClick={p.onProjects} aria-current={is('projects') || undefined}><Icon name="folder" size={15} /><span className="manager-nav-name">Projects</span></button>
          <button className="manager-nav-item" onClick={p.onMcp} aria-current={is('mcp') || undefined}><Icon name="mcp" size={15} /><span className="manager-nav-name">MCP</span></button>
          <button className="manager-nav-item manager-nav-more" onClick={() => setSection('more', !moreOpen)} aria-expanded={moreOpen}><Icon name="more" size={15} /><span className="manager-nav-name">More</span><Icon name="chevron" size={12} /></button>
          {moreOpen && (
            <div className="manager-nav-under" role="group" aria-label="More">
              <button className="manager-nav-item" onClick={p.onHistory} aria-current={is('history') || undefined}><Icon name="history" size={15} /><span className="manager-nav-name">History</span></button>
            </div>
          )}
        </nav>
        <section className="manager-section side-current" aria-label="Current">
          <div className="manager-section-head">
            <button className="manager-section-fold" aria-expanded={currentOpen} onClick={() => setSection('current', !currentOpen)}>
              <Icon name="chevron" size={12} /><Icon name="requests" size={13} /><span>Current</span>{p.currentUnread > 0 ? <span className="side-current-count unread">· {p.currentUnread} unread</span> : p.currentCount > 0 && <span className="side-current-count">{p.currentCount}</span>}
            </button>
          </div>
          {currentOpen && <div className="manager-section-body">{p.current}</div>}
        </section>
        {section('projects', 'Projects', 'folder', p.projects.map((pr) => {
          const needs = p.projectNeeds(pr.id);
          return (
            <Fragment key={pr.id}>
              <div className="manager-nav-row">
              <button className="manager-nav-item" onClick={toggle(pr.id, is('project', pr.id), () => p.onProject(pr.id))} aria-current={is('project', pr.id) || undefined} aria-expanded={unfolded(pr.id)} title={needsTitle(pr.name, needs)} aria-label={pr.name}>
                <ProjectMark project={pr} small /><span className="manager-nav-name">{pr.name}</span>
                {needs > 0 ? <span className="manager-badge">{needs}</span> : <span className="manager-nav-count">{p.projectCount(pr.id) || ''}</span>}
              </button>
              {editButton(`Edit ${pr.name}`, () => p.onEditProject(pr.id))}
              </div>
              {unfolded(pr.id) && kids}
            </Fragment>
          );
        }), { label: 'New project', onClick: p.onNewProject })}
        {section('rooms', 'Rooms', 'agents', p.rooms.map((r) => {
          // Its tasks that need you (a card of theirs, or blocked).
          const needs = needYou(p.boards[r.id], p.rows);
          return (
            <Fragment key={r.id}>
              <div className="manager-nav-row">
              <button className="manager-nav-item" onClick={toggle(r.id, is('room', r.id), () => p.onRoom(r))} aria-current={is('room', r.id) || undefined} aria-expanded={unfolded(r.id)} title={needsTitle(`Room: ${r.name}`, needs)} aria-label={`Room: ${r.name}`}>
                <RoomMark room={r} small /><span className="manager-nav-name">{r.name}</span>
                <RoomDots board={p.boards[r.id]} rows={p.rows} />
                {needs > 0 && <span className="manager-badge">{needs}</span>}
              </button>
              {editButton(`Edit the room ${r.name}`, () => p.onEditRoom(r.id))}
              </div>
              {unfolded(r.id) && kids}
            </Fragment>
          );
        }), { label: 'New room', onClick: p.onNewRoom })}
      </div>
      <footer className="manager-foot">
        <button className="icon-button" onClick={() => p.onShown(false)} title="Hide the sidebar" aria-label="Hide the sidebar" aria-expanded><Icon name="panelLeft" size={15} /></button>
        <button className="icon-button" onClick={() => void openOptions()} title="Settings" aria-label="Settings"><Icon name="settings" size={15} /></button>
      </footer>
    </div>
  );
}
