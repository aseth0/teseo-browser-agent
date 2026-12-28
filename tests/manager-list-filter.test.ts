import { describe, expect, it } from 'vitest';
import { agentsOf, DEFAULT_LIST_FILTER, filterSessions, isFiltered, listFilterOf } from '../src/manager/list-filter';
import type { Session } from '../src/manager/sessions';

// The filter of the Agents Panel sidebar's list of sessions.
const session = (id: string, agent: string, projectId?: string): Session =>
  ({ id, title: id, agent, state: 'saved', pinned: false, at: 1, children: [], watches: [], scripts: [], ...(projectId && { projectId }) });
const all = [session('a', 'Browser'), session('b', 'Writer', 'p1'), session('c', 'Browser', 'r1'), session('d', 'Notes', 'gone')];
const projects = new Set(['p1']);
const rooms = new Set(['r1']);
const ids = (kind: 'all' | 'projects' | 'rooms' | 'none', agent?: string) => filterSessions(all, { kind, ...(agent && { agent }) }, projects, rooms).map((s) => s.id);

describe('the list filter', () => {
  it('lists every session, those of a project, those of a room, or those of neither (a project gone counts as none)', () => {
    expect(ids('all')).toEqual(['a', 'b', 'c', 'd']);
    expect(ids('projects')).toEqual(['b']);
    expect(ids('rooms')).toEqual(['c']);
    expect(ids('none')).toEqual(['a', 'd']);
  });

  it('keeps one agent\'s, and offers the agents of the kind shown, by name', () => {
    expect(ids('all', 'Browser')).toEqual(['a', 'c']);
    expect(ids('projects', 'Browser')).toEqual([]);
    expect(agentsOf(all, 'all', projects, rooms)).toEqual(['Browser', 'Notes', 'Writer']);
    expect(agentsOf(all, 'none', projects, rooms)).toEqual(['Browser', 'Notes']);
  });

  it("lists a project's session open in the page whatever kind is shown, though not past the agent chosen", () => {
    const open = { ...session('e', 'Writer', 'p1'), row: { key: 'e' } };
    const list = (kind: 'rooms' | 'none', agent?: string) => filterSessions([...all, open], { kind, ...(agent && { agent }) }, projects, rooms).map((s) => s.id);
    expect(list('none')).toEqual(['a', 'd', 'e']);
    expect(list('rooms')).toEqual(['c', 'e']);
    expect(list('none', 'Browser')).toEqual(['a']);
  });

  it('reads back what was kept, anything else the default', () => {
    expect(listFilterOf(null)).toEqual(DEFAULT_LIST_FILTER);
    expect(listFilterOf({ kind: 'weeks', agent: 3, oldest: 'yes' })).toEqual({ kind: 'none' });
    expect(listFilterOf({ kind: 'rooms', agent: 'Writer', oldest: true })).toEqual({ kind: 'rooms', agent: 'Writer', oldest: true });
    expect([DEFAULT_LIST_FILTER, { kind: 'all' as const }, { kind: 'none' as const, oldest: true as const }].map(isFiltered)).toEqual([false, true, true]);
  });
});
