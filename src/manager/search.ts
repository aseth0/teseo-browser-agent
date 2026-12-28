// What the Agents Panel's search (entrypoints/manager/SearchPalette) finds: sessions (those open here and
// the saved ones, and the agents they started), projects, rooms and agents (one picked starts a session
// with it), by what is typed and the tab chosen. With nothing typed: the sessions that need you, then the
// latest touched. Pure.
import { plainTitle } from '../history/title-links';
import type { Session } from './sessions';

export type SearchTab = 'all' | 'sessions' | 'projects' | 'rooms' | 'agents';
export const SEARCH_TABS: readonly SearchTab[] = ['all', 'sessions', 'projects', 'rooms', 'agents'];
export const SEARCH_TAB_NAME: Record<SearchTab, string> = { all: 'All', sessions: 'Sessions', projects: 'Projects', rooms: 'Rooms', agents: 'Agents' };

interface Named {
  id: string;
  name: string;
}

export type SearchItem =
  | { kind: 'session'; id: string; title: string; sub: string; session: Session }
  | { kind: 'project' | 'room' | 'agent'; id: string; title: string; sub: string };

export interface SearchGroup {
  name: string;
  items: SearchItem[];
}

export interface Searched {
  sessions: Session[];
  projects: readonly Named[];
  rooms: readonly Named[];
  agents: readonly Named[]; // those a session can start with
}

const RECENT = 12; // the latest sessions shown with nothing typed
const FOUND = 30; // the sessions shown of those that match

const needsYou = (s: Session) => s.state === 'waiting' || s.state === 'failed';
const latestFirst = (a: Session, b: Session) => b.at - a.at;

export function search(query: string, tab: SearchTab, { sessions, projects, rooms, agents }: Searched): SearchGroup[] {
  const q = query.trim().toLowerCase();
  const has = (...texts: (string | undefined)[]) => !q || texts.some((t) => t?.toLowerCase().includes(q));
  const spaces = new Map([...projects, ...rooms].map((s) => [s.id, s.name]));
  const item = (s: Session): SearchItem => ({
    kind: 'session', id: s.id, title: plainTitle(s.title), session: s,
    sub: [s.agent, s.projectId && spaces.get(s.projectId)].filter(Boolean).join(' · '),
  });
  const every = sessions.flatMap((s) => [s, ...s.children]);
  const groups: SearchGroup[] = [];
  if (tab === 'all' || tab === 'sessions') {
    if (q) {
      const found = every.filter((s) => has(plainTitle(s.title), s.agent)).sort(latestFirst);
      groups.push({ name: 'Sessions', items: found.slice(0, FOUND).map(item) });
    } else {
      const needing = every.filter(needsYou).sort(latestFirst);
      const recent = every.filter((s) => !needsYou(s)).sort(latestFirst).slice(0, RECENT);
      groups.push({ name: 'Needs you', items: needing.map(item) }, { name: 'Recent', items: recent.map(item) });
    }
  }
  const named = (kind: 'project' | 'room' | 'agent', list: readonly Named[], sub: string): SearchItem[] =>
    list.filter((n) => has(n.name)).map((n) => ({ kind, id: n.id, title: n.name, sub }));
  if (tab === 'projects' || (tab === 'all' && q)) groups.push({ name: 'Projects', items: named('project', projects, 'Project') });
  if (tab === 'rooms' || (tab === 'all' && q)) groups.push({ name: 'Rooms', items: named('room', rooms, 'Room') });
  if (tab === 'agents' || (tab === 'all' && q)) groups.push({ name: 'Agents', items: named('agent', agents, 'New session with it') });
  return groups.filter((g) => g.items.length > 0);
}
