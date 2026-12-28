import { describe, expect, it } from 'vitest';
import { agentNameOf, panelRowOf, rowsReducer, startedRow, takenTabs, type Row } from '../src/manager/rows';
import { canResumeOn, restoredOf, savedOf } from '../src/manager/saved';
import { rowsResult } from '../src/agents/panel';
import type { ManagerStatus } from '../src/manager/protocol';

// A row of the Agents Panel with no page: an agent started by another (agent.start), or a room's task with no
// address. It has no tab until its agent uses a tool that works on a page and opens one of its own.
const status = (over: Partial<ManagerStatus> = {}): ManagerStatus => ({ state: 'idle', said: true, conversationId: 'c1', title: 'compare prices', step: 0, maxSteps: 15, agentName: 'Builder', model: 'm', given: 1, ...over });
const boss: Row = { key: 'p', tabId: 1 };
const child: Row = { key: 'w1', parent: 'p', agentName: 'Builder', title: 'compare prices', pending: [{ text: 'go', shown: 'go' }] };

describe('a row with no page', () => {
  it('is made with no tab, takes none, and works on the one its agent opens once its chat says so', () => {
    let state = rowsReducer({ rows: [boss], selected: 'p' }, { type: 'add', row: child });
    expect(state.rows[1]!.tabId).toBeUndefined();
    expect(takenTabs(state.rows)).toEqual([1]);
    expect(startedRow(child)).toBe(true);
    expect(startedRow(boss)).toBe(false);
    expect(startedRow({ projectId: 'p1' })).toBe(true); // a session of a project or a room (its moderator) too
    state = rowsReducer(state, { type: 'status', key: 'w1', status: status({ state: 'working' }) });
    expect(state.rows[1]!.tabId).toBeUndefined();
    state = rowsReducer(state, { type: 'status', key: 'w1', status: status({ state: 'working', tabId: 9, url: 'about:blank' }) });
    expect(state.rows[1]!.tabId).toBe(9);
    expect(takenTabs(state.rows)).toEqual([1, 9]);
  });

  it('None chosen in its chat: the row lets its tab go, and takes the one its agent opens later', () => {
    let state = rowsReducer({ rows: [boss], selected: 'p' }, { type: 'status', key: 'p', status: status({ tabId: 1 }) });
    state = rowsReducer(state, { type: 'status', key: 'p', status: status({ noPage: true }) });
    expect(state.rows[0]!).not.toHaveProperty('tabId');
    expect(takenTabs(state.rows)).toEqual([]);
    state = rowsReducer(state, { type: 'status', key: 'p', status: status({ tabId: 7 }) });
    expect(state.rows[0]!.tabId).toBe(7);
  });

  it('agent.wait reads one whose turn the user stopped as stopped, until it goes on', () => {
    const row = { ...child, pending: undefined, handed: 1, status: status({ stoppedByUser: true, answer: 'half' }) };
    expect(panelRowOf(row)).toMatchObject({ state: 'stopped' });
    expect(panelRowOf(row)).not.toHaveProperty('answer');
    expect(rowsResult([panelRowOf(row)])).toBe('Row w1 · Builder · stopped');
    expect(panelRowOf({ ...row, status: status({ stoppedByUser: true, state: 'working' }) }).state).toBe('working');
  });

  it('is kept with no tab, and read back so; rows other builds kept with a tab still load', () => {
    const saved = savedOf([{ ...child, status: status() }]);
    expect(saved).toEqual([{ key: 'w1', conversationId: 'c1', title: 'compare prices', agentName: 'Builder', parent: 'p' }]);
    const back = restoredOf(saved, new Set(['c1']));
    expect(back).toEqual([{ key: 'w1', conversationId: 'c1', stopped: true, title: 'compare prices', agentName: 'Builder', parent: 'p' }]);
    const older = [{ key: 'a', tabId: 4, conversationId: 'c1', url: 'https://shop.example.com/' }, { key: 'b', tabId: 'x', conversationId: 'c1' }];
    expect(restoredOf(older, new Set(['c1']))).toEqual([{ key: 'a', tabId: 4, conversationId: 'c1', stopped: true, url: 'https://shop.example.com/' }]);
    expect(canResumeOn(back[0]!, { id: 4, url: 'https://shop.example.com/' }, [])).toBe(false);
  });

  it('resumed after a reload, goes on with no page', () => {
    const state = rowsReducer({ rows: [boss, { ...child, tabId: 7, stopped: true }] }, { type: 'resume', key: 'w1', tabId: undefined, select: false });
    expect(state.rows[1]).toMatchObject({ stopped: false });
    expect(state.rows[1]!.tabId).toBeUndefined();
  });
});

describe("the name of a row's agent", () => {
  it('is what it was made with until its chat is on that agent: loading, the chat says the default one', () => {
    const row: Row = { ...child, agentId: 'builder' };
    expect(agentNameOf(row)).toBe('Builder');
    expect(agentNameOf({ ...row, status: status({ agentName: '🌐 Browser' }) })).toBe('Builder');
    expect(agentNameOf({ ...row, status: status({ agentId: 'builder', agentName: '🔨 Builder' }) })).toBe('🔨 Builder');
    expect(agentNameOf({ key: 'p', status: status({ agentName: '🌐 Browser' }) })).toBe('🌐 Browser');
  });
});
