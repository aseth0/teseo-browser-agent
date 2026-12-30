import { describe, expect, it } from 'vitest';
import { buildSessions, byState, needingYou, rowState, sections, unreadCount, withUnread, type ScriptEntry, type WatchEntry } from '../src/manager/sessions';
import type { ConversationMeta } from '../src/history/store';
import type { Row } from '../src/manager/rows';
import type { ManagerStatus } from '../src/manager/protocol';

// The agent manager's list: its rows and every other saved conversation, once each, grouped by what
// each needs, the rows an agent started under it and the running watches under their conversation.
const NOW = new Date(2026, 11, 11, 12).getTime();
const HOUR = 3_600_000;
const conv = (id: string, updatedAt: number, more: Partial<ConversationMeta> = {}): ConversationMeta => ({ id, title: id, createdAt: 0, updatedAt, turns: 1, ...more });
const status = (change: Partial<ManagerStatus>): ManagerStatus => ({ state: 'idle', said: true, conversationId: 'c', title: 'T', step: 0, maxSteps: 15, agentName: 'Browser', model: 'm', given: 0, ...change });
const row = (key: string, more: Partial<Row> = {}): Row => ({ key, tabId: 1, ...more });

describe('rowState', () => {
  it('has a session whose script runs on at work, one whose script waits for you among those that need you', () => {
    const script = (conversationId: string, asks = false): ScriptEntry => ({ id: `s-${conversationId}`, conversationId, tool: 'orders.review', at: '1/3 · Check', asks, wake: 'wakes the chat at the end' });
    const rows = [row('r', { status: status({ conversationId: 'c1' }) }), row('busy', { status: status({ conversationId: 'c4', state: 'working' }) })];
    const list = buildSessions(rows, ['c1', 'c2', 'c3', 'c4'].map((id) => conv(id, NOW)), new Map(), [], NOW, [script('c1'), script('c2', true), script('c4')]);
    expect(Object.fromEntries(list.map((s) => [s.conversationId, s.state]))).toEqual({ c1: 'script', c2: 'waiting', c3: 'saved', c4: 'working' });
    const by = byState(list, '', NOW);
    expect([by.needsYou, by.working, by.done].map((l) => l.map((s) => s.conversationId).sort())).toEqual([['c2'], ['c1', 'c4'], []]);
    expect(by.historyCount).toBe(1);
  });

  it("says what the row's chat does", () => {
    expect([
      rowState(row('a', { stopped: true })),
      rowState(row('b')),
      rowState(row('c', { status: status({ said: false }) })),
      rowState(row('d', { status: status({ state: 'working' }) })),
      rowState(row('e', { status: status({ state: 'waiting' }) })),
      rowState(row('f', { status: status({ failed: true }) })),
      rowState(row('g', { status: status({}) })),
      rowState(row('h', { conversationId: 'c' })), // its chat still loading
      rowState(row('i', { conversationId: 'c', status: status({ said: false }) })),
    ]).toEqual(['stopped', 'new', 'new', 'working', 'waiting', 'failed', 'done', 'done', 'done']);
  });
});

describe('the tabs to go to', () => {
  const task = (id: string, tool: string, tabId?: number): ScriptEntry => ({ id, conversationId: 'c', tool, asks: false, wake: '', ...(tabId !== undefined && { tabId }) });
  const goTo = (rows: Row[], open: number[] | undefined, ...scripts: ScriptEntry[]) =>
    buildSessions(rows, [conv('c', NOW)], new Map(), [], NOW, scripts, open && new Set(open)).find((s) => s.conversationId === 'c')!.goTo;
  const live = row('r', { tabId: 1, status: status({}) });
  it("is the row's, with no task on a tab", () => {
    expect(goTo([live], [1])).toEqual([{ tabId: 1 }]);
    expect(goTo([live], [1], task('t', 'jobs.run'))).toEqual([{ tabId: 1 }]);
  });
  it("is its background task's, not the row's, also for a saved session with no row or a stopped one", () => {
    expect(goTo([live], [1, 5], task('t', 'jobs.run', 5))).toEqual([{ tabId: 5 }]);
    expect(goTo([], [5], task('t', 'jobs.run', 5))).toEqual([{ tabId: 5 }]);
    expect(goTo([row('r', { conversationId: 'c', stopped: true })], [1, 5], task('t', 'jobs.run', 5))).toEqual([{ tabId: 5 }]);
  });
  it('is one for each of several tasks, named, those of one name told apart', () => {
    expect(goTo([live], [5, 6, 8], task('t', 'jobs.run', 5), task('u', 'orders.review', 6), task('v', 'jobs.run', 8))).toEqual([
      { tabId: 5, of: 'jobs.run (1)' }, { tabId: 6, of: 'orders.review' }, { tabId: 8, of: 'jobs.run (2)' },
    ]);
  });
  it('leaves out a tab that is gone, and is none with none left', () => {
    expect(goTo([live], [1], task('t', 'jobs.run', 5))).toEqual([{ tabId: 1 }]);
    expect(goTo([live], [], task('t', 'jobs.run', 5))).toBeUndefined();
    expect(goTo([row('r', { conversationId: 'c', stopped: true })], [1])).toBeUndefined(); // its id may be another's by now
  });
  it('has them all while the tabs open are not known yet', () => {
    expect(goTo([live], undefined)).toEqual([{ tabId: 1 }]);
  });
});

describe('buildSessions', () => {
  it("shows a row by its saved title once the user or the model gave it one, else by its chat's", () => {
    const r = [row('r', { status: status({ conversationId: 'c1', title: 'The cut message' }) })];
    const titled = (more: Partial<ConversationMeta>) => buildSessions(r, [conv('c1', NOW, { title: 'Saved', ...more })], new Map(), [], NOW)[0]!.title;
    expect([titled({}), titled({ titleByModel: true }), titled({ titleSetByUser: true })]).toEqual(['The cut message', 'Saved', 'Saved']);
    const task = [row('t', { task: 1, title: 'Task title', status: status({ conversationId: 'c1' }) })];
    expect(buildSessions(task, [conv('c1', NOW, { title: 'Mine', titleSetByUser: true })], new Map(), [], NOW)[0]!.title).toBe('Mine');
  });

  it('lists each conversation once: as its row when a row has it', () => {
    const list = buildSessions([row('r', { status: status({ conversationId: 'c1', title: 'Shown' }) })], [conv('c1', NOW), conv('c2', NOW - HOUR)], new Map(), [], NOW);
    expect(list.map((s) => [s.id, s.title, s.state])).toEqual([['r', 'Shown', 'done'], ['c2', 'c2', 'saved']]);
  });

  it('puts the rows an agent started under it, and a watch under the conversation that set it', () => {
    const watch: WatchEntry = { id: 'w', conversationId: 'c2', title: 'Export', condition: '"Download" appears', expiresAt: NOW + HOUR };
    const rows = [row('boss', { status: status({ state: 'working', conversationId: 'c1' }) }), row('kid', { parent: 'boss', status: status({ state: 'working', conversationId: 'k' }) })];
    const list = buildSessions(rows, [conv('c2', NOW - 2 * HOUR)], new Map(), [watch], NOW);
    expect(list.map((s) => s.id)).toEqual(['boss', 'c2']);
    expect(list[0]!.children.map((s) => s.id)).toEqual(['kid']);
    expect([list[1]!.state, list[1]!.watches.map((w) => w.id)]).toEqual(['watching', ['w']]);
  });

  it("names a row's agent by its chat once that chat has read it", () => {
    const loading = buildSessions([row('r', { agentId: 'shop', agentName: '🛒 Shopper', status: status({ agentName: 'Browser' }) })], [], new Map(), [], NOW);
    const read = buildSessions([row('r', { agentId: 'shop', agentName: '🛒 Shopper', status: status({ agentId: 'shop', agentName: '🛒 Shop' }) })], [], new Map(), [], NOW);
    expect([loading[0]!.agent, read[0]!.agent]).toEqual(['🛒 Shopper', '🛒 Shop']);
  });

  it('marks a conversation open in another chat, not one open here', () => {
    const list = buildSessions([], [conv('a', NOW), conv('b', NOW), conv('c', NOW)], new Map([['a', 'chat'], ['b', 'floating'], ['c', 'manager']] as const), [], NOW);
    expect(list.map((s) => s.held)).toEqual(['chat', 'floating', undefined]);
  });
});

describe('sections', () => {
  it("lists the page's sessions first, by what each needs; then the history, pinned first, by day", () => {
    const rows = [row('done', { status: status({ conversationId: 'cd' }) }), row('w', { status: status({ state: 'waiting', conversationId: 'cw' }) }), row('run', { status: status({ state: 'working', conversationId: 'cr' }) }), row('f', { status: status({ failed: true, conversationId: 'cf' }) })];
    const today = new Date(NOW).setHours(0, 0, 0, 0);
    const watch: WatchEntry = { id: 'wt', conversationId: 'watched', title: 'Export', condition: 'done', expiresAt: NOW + HOUR };
    const saved = [conv('pin', today - 10 * 86_400_000, { pinned: true }), conv('old', today - 10 * 86_400_000), conv('yday', today - HOUR), conv('t1', today + HOUR), conv('t2', today + 2 * HOUR), conv('watched', today - 3 * 86_400_000)];
    const list = buildSessions(rows, saved, new Map(), [watch], NOW);
    const { open, history, historyCount } = sections(list, 'all', '', NOW);
    expect(open.map((s) => s.id)).toEqual(['w', 'f', 'run', 'watched', 'done']);
    expect(history.map(([g, ss]) => [g, ss.map((s) => s.id)])).toEqual([
      ['Pinned', ['pin']],
      ['Today', ['t2', 't1']],
      ['Yesterday', ['yday']],
      ['Earlier', ['old']],
    ]);
    expect(historyCount).toBe(5);
    expect(needingYou(list)).toBe(2);
  });

  it('searches titles and agents, and filters; a parent shows for a child that matches', () => {
    const rows = [row('boss', { status: status({ conversationId: 'c1', title: 'Plan', agentName: 'Builder' }) }), row('kid', { parent: 'boss', status: status({ state: 'waiting', conversationId: 'k', title: 'Check prices' }) })];
    const list = buildSessions(rows, [conv('x', NOW, { title: 'Read the news', agent: '🔎 Research' })], new Map(), [], NOW);
    const ids = (filter: Parameters<typeof sections>[1], query = '') => {
      const { open, history } = sections(list, filter, query, NOW);
      return [...open, ...history.flatMap(([, ss]) => ss)].map((s) => s.id);
    };
    expect(ids('all', 'research')).toEqual(['x']);
    expect(ids('all', 'prices')).toEqual(['boss']);
    expect(ids('needs-you')).toEqual(['boss']);
    expect(ids('here')).toEqual(['boss']);
    expect(ids('elsewhere')).toEqual([]);
  });

  it("a room task's row is titled with its task, not the brief its chat begins with", () => {
    const [task] = buildSessions([row('t', { task: 2, roomId: 'r', title: 'Read the deals', status: status({ title: 'Read the deals ## Done when One line' }) })], [], new Map(), [], NOW);
    expect(task!.title).toBe('Read the deals');
  });
});

describe('the unread sessions', () => {
  const news = (at: number) => ({ last: { at, kind: 'answer' as const, text: 'Two are late.' } });
  const rows = [
    row('done', { status: status({ conversationId: 'cd' }) }), row('late', { status: status({ conversationId: 'cl' }) }), row('w', { status: status({ state: 'waiting', conversationId: 'cw' }) }),
    row('run', { status: status({ state: 'working', conversationId: 'cr' }) }), row('boss', { status: status({ conversationId: 'cb' }) }), row('kid', { parent: 'boss', status: status({ conversationId: 'ck' }) }),
  ];
  const saved = ['cd', 'cl', 'cw', 'cr', 'cb', 'ck', 'old'].map((id, i) => conv(id, NOW - i * HOUR));
  const list = withUnread(buildSessions(rows, saved, new Map(), [], NOW), { cl: news(5), cw: news(5), ck: news(5), old: { unread: true }, cd: { ...news(5), readAt: 6 } });

  it('say what happened in them, and are counted with those under another', () => {
    expect(list.find((s) => s.id === 'late')!.unread).toEqual({ text: 'Two are late.', failed: false });
    expect(list.find((s) => s.id === 'done')!.unread).toBeUndefined();
    expect(list.find((s) => s.id === 'old')!.unread).toEqual({ failed: false });
    expect(unreadCount(list.filter((s) => s.row))).toBe(3); // late, w and boss's kid
  });

  it('go first after those that need you, one whose agent has an unread one too; the history keeps its order', () => {
    const by = byState(list, '', NOW);
    expect([by.needsYou, by.unread, by.working, by.done].map((l) => l.map((s) => s.id))).toEqual([['w'], ['late', 'boss'], ['run'], ['done']]);
    expect(by.history.flatMap(([, l]) => l.map((s) => s.id))).toEqual(['old']);
  });
});
