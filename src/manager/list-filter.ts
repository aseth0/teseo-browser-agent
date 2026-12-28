// The filter of the Agents Panel sidebar's list of sessions (entrypoints/manager/SideSessions): which
// sessions it lists (every one, those of a project, those of a room, or those of neither), of which agent,
// and in which order. Pure.
import type { Session } from './sessions';

export type ListKind = 'all' | 'projects' | 'rooms' | 'none';
export const LIST_KINDS: readonly ListKind[] = ['all', 'projects', 'rooms', 'none'];
export const LIST_KIND_NAME: Record<ListKind, string> = { all: 'All', projects: 'Projects', rooms: 'Rooms', none: 'Unassigned' };

export interface ListFilter {
  kind: ListKind;
  agent?: string; // only this agent's sessions (its name)
  oldest?: true; // the oldest first (else the latest)
}
// As Home's list was: the sessions of no project and no room, the latest first.
export const DEFAULT_LIST_FILTER: ListFilter = { kind: 'none' };

// What was kept, read back: anything else is the default.
export function listFilterOf(kept: unknown): ListFilter {
  if (!kept || typeof kept !== 'object') return DEFAULT_LIST_FILTER;
  const { kind, agent, oldest } = kept as Record<string, unknown>;
  return {
    kind: (LIST_KINDS as readonly unknown[]).includes(kind) ? (kind as ListKind) : DEFAULT_LIST_FILTER.kind,
    ...(typeof agent === 'string' && agent && { agent }),
    ...(oldest === true && { oldest }),
  };
}

export const isFiltered = (f: ListFilter): boolean => f.kind !== DEFAULT_LIST_FILTER.kind || f.agent !== undefined || !!f.oldest;

const ofKind = (s: Session, kind: ListKind, projects: ReadonlySet<string>, rooms: ReadonlySet<string>): boolean => {
  const inProject = !!s.projectId && projects.has(s.projectId);
  const inRoom = !!s.projectId && rooms.has(s.projectId);
  return kind === 'all' || (kind === 'projects' ? inProject : kind === 'rooms' ? inRoom : !inProject && !inRoom);
};

// A project's session open in the page: listed whatever kind is shown (with those of no project too), so that
// what is at work is in sight; its saved conversations follow the filter, as the history does.
const openInProject = (s: Session, projects: ReadonlySet<string>): boolean => !!s.row && !!s.projectId && projects.has(s.projectId);

// The sessions the filter lists, in the order given (the list orders them).
export function filterSessions(sessions: Session[], f: ListFilter, projects: ReadonlySet<string>, rooms: ReadonlySet<string>): Session[] {
  return sessions.filter((s) => (ofKind(s, f.kind, projects, rooms) || openInProject(s, projects)) && (f.agent === undefined || s.agent === f.agent));
}

// The agents to choose among: those of the sessions of that kind, by name.
export function agentsOf(sessions: Session[], kind: ListKind, projects: ReadonlySet<string>, rooms: ReadonlySet<string>): string[] {
  const names = new Set(sessions.filter((s) => ofKind(s, kind, projects, rooms)).flatMap((s) => (s.agent ? [s.agent] : [])));
  return [...names].sort((a, b) => a.localeCompare(b));
}
