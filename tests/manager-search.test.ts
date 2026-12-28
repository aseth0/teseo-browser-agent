import { describe, expect, it } from 'vitest';
import { search } from '../src/manager/search';
import type { Session } from '../src/manager/sessions';

// What the Agents Panel's search finds.
const session = (id: string, title: string, at: number, more: Partial<Session> = {}): Session =>
  ({ id, title, agent: 'Browser', state: 'saved', pinned: false, at, children: [], watches: [], scripts: [], ...more });
const sessions = [
  session('a', 'Fix the links', 1, { projectId: 'p1' }),
  session('b', 'Buy the tickets', 3, { state: 'waiting', agent: 'Shopper', children: [session('b1', 'Compare prices', 2, { agent: 'Reader' })] }),
  session('c', 'Read the news', 5),
];
const projects = [{ id: 'p1', name: 'Docs cleanup' }];
const rooms = [{ id: 'r1', name: 'Shopping' }];
const agents = [{ id: 'browser', name: 'Browser' }, { id: 'shopper', name: 'Shopper' }];
const found = (query: string, tab: 'all' | 'sessions' | 'projects' | 'rooms' | 'agents' = 'all') =>
  search(query, tab, { sessions, projects, rooms, agents }).map((g) => [g.name, g.items.map((i) => i.title)]);

describe('the search', () => {
  it('with nothing typed: those that need you, then the latest, the agents they started among them', () => {
    expect(found('')).toEqual([['Needs you', ['Buy the tickets']], ['Recent', ['Read the news', 'Compare prices', 'Fix the links']]]);
    expect(found('', 'projects')).toEqual([['Projects', ['Docs cleanup']]]);
    expect(found('', 'rooms')).toEqual([['Rooms', ['Shopping']]]);
  });

  it('finds sessions by title or agent, and projects and rooms by name, in the tab chosen', () => {
    expect(found('the')).toEqual([['Sessions', ['Read the news', 'Buy the tickets', 'Fix the links']]]);
    expect(found('reader')).toEqual([['Sessions', ['Compare prices']]]);
    expect(found('shop')).toEqual([['Sessions', ['Buy the tickets']], ['Rooms', ['Shopping']], ['Agents', ['Shopper']]]);
    expect(found('', 'agents')).toEqual([['Agents', ['Browser', 'Shopper']]]);
    expect(found('shop', 'rooms')).toEqual([['Rooms', ['Shopping']]]);
    expect(found('docs', 'sessions')).toEqual([]);
    expect(found('nothing like it')).toEqual([]);
  });

  it("says a session's agent and its project or room", () => {
    const [group] = search('links', 'all', { sessions, projects, rooms, agents });
    expect(group!.items[0]!.sub).toBe('Browser · Docs cleanup');
  });
});
